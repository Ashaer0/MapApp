import type { FeatureCollection } from 'geojson';
import type { PoolClient } from 'pg';
import { db } from '../config/db';
import type { LayerVersion, MapLayer, TimelineDate, TimelineVersion, VersionMeta } from '../types/layers.types';


// ---------- Shapes ----------

// Reads the shapes of these versions in ONE query, as GeoJSON geometry.
// = ANY($1) means "layer_id is one of these ids". ST_AsGeoJSON(geom, 7) = 7 decimals, same as saved.
async function findShapes(layerIds: number[]) {
  const { rows } = await db.query(
    `SELECT layer_id, properties, ST_AsGeoJSON(geom, 7)::json AS geometry
       FROM map_layer_features
      WHERE layer_id = ANY($1::int[])
      ORDER BY id`,
    [layerIds],
  );
  return rows;
}

// Saves all the shapes of one version in ONE query.
// jsonb_array_elements splits the list into one row per shape (f).
// WITH ORDINALITY gives each shape its position (n), ORDER BY n saves them in the same order.
// Exported: the "Import map" tab saves layers with it too (mapImport.repository.ts).
export async function saveShapes(client: PoolClient, layerId: number, geojson: FeatureCollection): Promise<void> {
  await client.query(
    `INSERT INTO map_layer_features (layer_id, properties, geom)
     SELECT $1,
            COALESCE(f -> 'properties', '{}'::jsonb),
            ST_SetSRID(ST_GeomFromGeoJSON(f ->> 'geometry'), 4326)
       FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS t(f, n)
      ORDER BY n`,
    [layerId, JSON.stringify(geojson.features)],
  );
}

// ---------- Reading ----------

// The newest version of every layer, with its side and its shapes.
// includeHidden = false (public map): without the layers the admin hid. true (the admin's map editor): all of them.
// to_char returns the date as plain text ("2026-10-24") so it never shifts by timezone.
export async function findLatest(includeHidden = false): Promise<MapLayer[]> {
  const { rows } = await db.query(
    `SELECT l.id, l.name, l.side_id, s.name AS side_name, COALESCE(s.color, '#64748b') AS side_color, COALESCE(s.country_code, l.country_code) AS country_code,
            to_char(l.snapshot_date, 'YYYY-MM-DD') AS snapshot_date,
            l.name IN (SELECT name FROM hidden_layers) AS hidden
       FROM map_layers l
       LEFT JOIN sides s ON s.id = l.side_id
      WHERE l.snapshot_date = (SELECT MAX(m.snapshot_date) FROM map_layers m WHERE m.name = l.name)
        AND ($1 OR l.name NOT IN (SELECT name FROM hidden_layers)) -- $1 = true: keep the hidden ones too
      ORDER BY l.snapshot_date DESC`,
    [includeHidden],
  );

  const shapes = await findShapes(rows.map((layer) => layer.id));

  // No database query here: just give each layer its own shapes (JavaScript only)
  for (const layer of rows) {
    const features = shapes
      .filter((shape) => shape.layer_id === layer.id)
      .map((shape) => ({ type: 'Feature', properties: shape.properties, geometry: shape.geometry }));
    layer.geojson = { type: 'FeatureCollection', features };
  }
  return rows;
}

// Every version of every layer (for the admin list). shape_count = how many shapes it has, hidden = the admin hid this layer.
// area_km2 = the areas added up (ST_Dimension 2 = areas; geography = on the real Earth, in m²). Areas that
// overlap count twice: it shows how much was drawn, and how it changed from one version to the next.
export async function findVersions(): Promise<LayerVersion[]> {
  const { rows } = await db.query<LayerVersion>(
    `SELECT l.id, l.name, l.side_id, s.name AS side_name, COALESCE(s.color, '#64748b') AS side_color, COALESCE(s.country_code, l.country_code) AS country_code,
            to_char(l.snapshot_date, 'YYYY-MM-DD') AS snapshot_date,
            f.shape_count, f.area_km2,
            l.name IN (SELECT name FROM hidden_layers) AS hidden,
            a.username AS created_by_username,
            l.note, l.source, l.updated_at,
            (SELECT c.checked_at FROM layer_checks c WHERE c.name = l.name) AS checked_at
       FROM map_layers l
       LEFT JOIN sides s ON s.id = l.side_id
       JOIN admins a ON a.id = l.created_by
       CROSS JOIN LATERAL (
         SELECT COUNT(*)::int AS shape_count,
                COALESCE(SUM(ST_Area(geom::geography)) FILTER (WHERE ST_Dimension(geom) = 2), 0) / 1e6 AS area_km2
           FROM map_layer_features WHERE layer_id = l.id
       ) f
      ORDER BY l.name COLLATE natural_sort, l.snapshot_date DESC`,
  );
  return rows.map((r) => ({ ...r, area_km2: Number(r.area_km2) }));
}

// One version, with its full shapes, for the admin (compare two versions, put an old one back). null = no such version.
export async function findVersion(id: number): Promise<(MapLayer & { note: string | null }) | null> {
  const { rows } = await db.query(
    `SELECT l.id, l.name, l.side_id, s.name AS side_name, COALESCE(s.color, '#64748b') AS side_color, COALESCE(s.country_code, l.country_code) AS country_code,
            to_char(l.snapshot_date, 'YYYY-MM-DD') AS snapshot_date,
            l.name IN (SELECT name FROM hidden_layers) AS hidden, l.note
       FROM map_layers l
       LEFT JOIN sides s ON s.id = l.side_id
      WHERE l.id = $1`,
    [id],
  );
  if (!rows[0]) return null;
  const shapes = await findShapes([id]);
  return {
    ...rows[0],
    geojson: { type: 'FeatureCollection', features: shapes.map((s) => ({ type: 'Feature', properties: s.properties, geometry: s.geometry })) },
  };
}

// "This layer is still right": remembered until its next version
export async function setChecked(name: string, adminId: number): Promise<void> {
  await db.query(
    `INSERT INTO layer_checks (name, checked_at, checked_by) VALUES ($1, now(), $2)
     ON CONFLICT (name) DO UPDATE SET checked_at = now(), checked_by = $2`,
    [name, adminId],
  );
}

// The id of the version with this name + date, or null if there is none.
export async function findIdByNameAndDate(name: string, snapshotDate: string): Promise<number | null> {
  const { rows } = await db.query('SELECT id FROM map_layers WHERE name = $1 AND snapshot_date = $2', [name, snapshotDate]);
  return rows[0]?.id ?? null;
}

// Who this layer name already belongs to: its side (null = no side) and the country of a layer without a side.
// null = the name is new.
export async function findOwnerByName(name: string): Promise<{ side_id: number | null; country_code: string | null } | null> {
  const { rows } = await db.query('SELECT side_id, country_code FROM map_layers WHERE name = $1 LIMIT 1', [name]);
  return rows[0] ?? null;
}

// ---------- The timeline (‹ date ›) ----------
// Every saved version is kept, with its date, so the map can show any past date:
// for each layer, the newest version ON OR BEFORE that date. Hidden layers are never shown.

// The dates on which a layer changed, with its country: the ‹ › arrows jump between them.
// e.g. [{ date: "2025-03-10", country_code: "YE" }, …], oldest first
export async function findTimelineDates(): Promise<TimelineDate[]> {
  const { rows } = await db.query<TimelineDate>(
    `SELECT DISTINCT to_char(l.snapshot_date, 'YYYY-MM-DD') AS date, COALESCE(s.country_code, l.country_code) AS country_code
       FROM map_layers l
       LEFT JOIN sides s ON s.id = l.side_id
      WHERE l.name NOT IN (SELECT name FROM hidden_layers)
      ORDER BY date`,
  );
  return rows;
}

// The version of each layer that was showing on this date. Only short info, no shapes (they come one by one).
// DISTINCT ON (l.name) keeps ONE row per layer name: the first in the ORDER BY, which is its newest date.
// A layer with no version yet on that date gives no row: it did not exist yet.
// stamp = when its shapes last changed, as a number (seconds): part of the version's address.
export async function findVersionsAt(date: string): Promise<TimelineVersion[]> {
  const { rows } = await db.query<TimelineVersion>(
    `SELECT DISTINCT ON (l.name)
            l.id, l.name, l.side_id, s.name AS side_name, COALESCE(s.color, '#64748b') AS side_color, COALESCE(s.country_code, l.country_code) AS country_code,
            to_char(l.snapshot_date, 'YYYY-MM-DD') AS snapshot_date,
            extract(epoch FROM l.updated_at)::bigint AS stamp
       FROM map_layers l
       LEFT JOIN sides s ON s.id = l.side_id
      WHERE l.snapshot_date <= $1
        AND l.name NOT IN (SELECT name FROM hidden_layers)
      ORDER BY l.name, l.snapshot_date DESC`,
    [date],
  );
  return rows.map((r) => ({ ...r, stamp: Number(r.stamp) })); // bigint comes back as text
}

// One version, if visitors may see it (not a hidden layer). null = no such version, or hidden.
export async function findPublicVersion(id: number): Promise<TimelineVersion | null> {
  const { rows } = await db.query<TimelineVersion>(
    `SELECT l.id, l.name, l.side_id, s.name AS side_name, COALESCE(s.color, '#64748b') AS side_color, COALESCE(s.country_code, l.country_code) AS country_code,
            to_char(l.snapshot_date, 'YYYY-MM-DD') AS snapshot_date,
            extract(epoch FROM l.updated_at)::bigint AS stamp
       FROM map_layers l
       LEFT JOIN sides s ON s.id = l.side_id
      WHERE l.id = $1
        AND l.name NOT IN (SELECT name FROM hidden_layers)`,
    [id],
  );
  return rows[0] ? { ...rows[0], stamp: Number(rows[0].stamp) } : null;
}

// The shapes of one version, made lighter for the timeline:
// ST_SimplifyPreserveTopology drops points closer than 0.0005° (about 50 m) — invisible on the map, often
// several times less data — without making a shape cross itself. Points (icons, labels) stay as they are.
// ST_AsGeoJSON(…, 6) = 6 decimals (about 10 cm), plenty for a map.
export async function findSimplifiedShapes(id: number) {
  const { rows } = await db.query(
    `SELECT properties, ST_AsGeoJSON(ST_SimplifyPreserveTopology(geom, 0.0005), 6)::json AS geometry
       FROM map_layer_features
      WHERE layer_id = $1
      ORDER BY id`,
    [id],
  );
  return rows;
}

// ---------- Writing ----------
// Saving takes several queries (the version + its shapes), so they run in a transaction:
// BEGIN … COMMIT = all saved together; if one fails, ROLLBACK = nothing is saved.
// A transaction must use one connection (client), not the pool.

// Saves a new version with its shapes and returns its id.
// sideId null = a layer without a side: then countryCode is its country (otherwise it comes from the side)
export async function insert(name: string, sideId: number | null, countryCode: string | null, snapshotDate: string, geojson: FeatureCollection, createdBy: number, meta?: VersionMeta): Promise<number> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      'INSERT INTO map_layers (name, side_id, country_code, snapshot_date, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [name, sideId, sideId === null ? countryCode : null, snapshotDate, createdBy],
    );
    if (meta) await client.query('UPDATE map_layers SET note = $1, source = $2 WHERE id = $3', [meta.note, meta.source, rows[0].id]);
    await saveShapes(client, rows[0].id, geojson);
    await client.query('COMMIT');
    return rows[0].id;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release(); // give the connection back to the pool
  }
}

// Same name + date uploaded again: delete the old shapes, save the new ones.
export async function replaceShapes(id: number, geojson: FeatureCollection, createdBy: number, meta?: VersionMeta): Promise<void> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM map_layer_features WHERE layer_id = $1', [id]);
    await saveShapes(client, id, geojson);
    // updated_at: the version's shapes changed, so its address for the timeline changes too (see timeline.sql)
    await client.query('UPDATE map_layers SET created_by = $1, updated_at = now() WHERE id = $2', [createdBy, id]);
    if (meta) await client.query('UPDATE map_layers SET note = $1, source = $2 WHERE id = $3', [meta.note, meta.source, id]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Returns how many rows were deleted (0 = no version with that id).
// Its shapes are deleted automatically (ON DELETE CASCADE).
// If it was the layer's last version, its "hidden" mark goes too: a new layer with the same name starts shown.
export async function deleteById(id: number): Promise<number> {
  const result = await db.query('DELETE FROM map_layers WHERE id = $1', [id]);
  await db.query('DELETE FROM hidden_layers WHERE name NOT IN (SELECT name FROM map_layers)');
  return result.rowCount ?? 0;
}

// ---------- Show / hide a layer on the public map ----------

// true if a layer (any version) has this name
export async function nameExists(name: string): Promise<boolean> {
  const { rows } = await db.query('SELECT 1 FROM map_layers WHERE name = $1 LIMIT 1', [name]);
  return rows.length > 0;
}

// Hidden → a row in hidden_layers (ON CONFLICT DO NOTHING: already hidden is fine). Shown → no row.
export async function setHidden(name: string, hidden: boolean): Promise<void> {
  if (hidden) {
    await db.query('INSERT INTO hidden_layers (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [name]);
  } else {
    await db.query('DELETE FROM hidden_layers WHERE name = $1', [name]);
  }
}
// One version saved inside a transaction the caller opened (an upload split into several layers: all or nothing).
// Same name + date → its shapes are replaced; otherwise a new version. Returns its id and whether it replaced one.
export async function saveVersionWith(
  client: PoolClient,
  name: string,
  sideId: number | null,
  countryCode: string | null,
  snapshotDate: string,
  geojson: FeatureCollection,
  createdBy: number,
  meta: VersionMeta,
): Promise<{ id: number; replaced: boolean }> {
  const found = await client.query<{ id: number }>('SELECT id FROM map_layers WHERE name = $1 AND snapshot_date = $2', [name, snapshotDate]);
  let id = found.rows[0]?.id;
  const replaced = id !== undefined;
  if (id !== undefined) {
    await client.query('DELETE FROM map_layer_features WHERE layer_id = $1', [id]);
    // updated_at: the version's shapes changed, so its address for the timeline changes too (see timeline.sql)
    await client.query('UPDATE map_layers SET created_by = $1, updated_at = now() WHERE id = $2', [createdBy, id]);
  } else {
    const inserted = await client.query<{ id: number }>(
      'INSERT INTO map_layers (name, side_id, country_code, snapshot_date, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [name, sideId, sideId === null ? countryCode : null, snapshotDate, createdBy],
    );
    id = inserted.rows[0].id;
  }
  await client.query('UPDATE map_layers SET note = $1, source = $2 WHERE id = $3', [meta.note, meta.source, id]);
  await saveShapes(client, id, geojson);
  return { id, replaced };
}
