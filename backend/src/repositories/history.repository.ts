import type { PoolClient } from 'pg';
import { db } from '../config/db';
import type { HistoryEvent, HistoryInput, HistoryMover, HistoryStep, HistorySummary, HistoryWeapon } from '../types/history.types';

// A time as text exactly as saved: "2026-01-03T09:00" (no time zone, so nothing shifts it)
const TIME = (column: string) => `to_char(${column}, 'YYYY-MM-DD"T"HH24:MI')`;
const POINT = (lng: string, lat: string) => `ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)`;

const LIST_COLUMNS = `h.id, h.title, h.summary, h.language, h.country_code, c.name_en AS country_name,
       ST_X(h.label_geom) AS label_lng, ST_Y(h.label_geom) AS label_lat,
       ${TIME('h.starts_at')} AS starts_at, ${TIME('h.ends_at')} AS ends_at, h.time_label,
       h.cover_image_id, h.status, h.published_at, h.updated_at,
       (SELECT count(*) FROM history_steps st WHERE st.event_id = h.id)::int AS step_count,
       (SELECT count(*) FROM history_movers mv WHERE mv.event_id = h.id)::int AS mover_count`;
// step_count and mover_count are for the list cards: "5 steps · 4 movers".
// (No SQL "--" comment inside LIST_COLUMNS: findById adds more columns after it on the same line, and a comment would hide them.)

// ---------- Reading ----------

// Published stories, newest event first (for the map labels)
export async function findPublished(): Promise<HistorySummary[]> {
  const { rows } = await db.query<HistorySummary>(
    `SELECT ${LIST_COLUMNS}
       FROM history_events h
       LEFT JOIN countries c ON c.code = h.country_code
      WHERE h.status = 'published'
      ORDER BY h.starts_at DESC`,
  );
  return rows;
}

// Every story, drafts too (the admin list), the last changed first
export async function findAllForAdmin(): Promise<HistorySummary[]> {
  const { rows } = await db.query<HistorySummary>(
    `SELECT ${LIST_COLUMNS}
       FROM history_events h
       LEFT JOIN countries c ON c.code = h.country_code
      ORDER BY h.updated_at DESC`,
  );
  return rows;
}

// One whole story: the parent, then its 3 children (WHERE event_id = the story). null = no story with this id.
// forVisitors: "Weapons used" also gets the weapons chosen on a mover, even if the admin didn't list them,
// so every weapon flying on the map shows in the tab (with its range). The admin form gets only its own list.
export async function findById(id: number, forVisitors = false): Promise<HistoryEvent | null> {
  const { rows } = await db.query(
    `SELECT ${LIST_COLUMNS}, h.why, h.sources
       FROM history_events h
       LEFT JOIN countries c ON c.code = h.country_code
      WHERE h.id = $1`,
    [id],
  );
  if (rows.length === 0) return null;

  const steps = await db.query<HistoryStep>(
    `SELECT id, ${TIME('happens_at')} AS happens_at, title, body, image_id, source,
            ST_X(camera_geom) AS camera_lng, ST_Y(camera_geom) AS camera_lat, camera_zoom::float8 AS camera_zoom
       FROM history_steps
      WHERE event_id = $1
      ORDER BY happens_at, id`,
    [id],
  );
  const movers = await db.query<HistoryMover>(
    `SELECT id, kind, label,
            ST_X(from_geom) AS from_lng, ST_Y(from_geom) AS from_lat, ST_X(to_geom) AS to_lng, ST_Y(to_geom) AS to_lat,
            ${TIME('departs_at')} AS departs_at, ${TIME('arrives_at')} AS arrives_at, approximate, weapon_id
       FROM history_movers
      WHERE event_id = $1
      ORDER BY departs_at, id`,
    [id],
  );
  const weapons = await db.query<HistoryWeapon>(
    forVisitors
      ? // The listed weapons + the movers' weapons (UNION also removes doubles). The note comes from the list, if any.
        `SELECT w.id AS weapon_id, COALESCE(hw.note, '') AS note, w.name, w.range_km, t.name AS type_name
           FROM weapons w
           JOIN weapon_types t ON t.id = w.weapon_type_id
           LEFT JOIN history_weapons hw ON hw.event_id = $1 AND hw.weapon_id = w.id
          WHERE w.id IN (SELECT weapon_id FROM history_weapons WHERE event_id = $1
                         UNION
                         SELECT weapon_id FROM history_movers WHERE event_id = $1 AND weapon_id IS NOT NULL)
          ORDER BY w.name`
      : `SELECT hw.weapon_id, hw.note, w.name, w.range_km, t.name AS type_name
           FROM history_weapons hw
           JOIN weapons w ON w.id = hw.weapon_id
           JOIN weapon_types t ON t.id = w.weapon_type_id
          WHERE hw.event_id = $1
          ORDER BY w.name`,
    [id],
  );
  return { ...rows[0], steps: steps.rows, movers: movers.rows, weapons: weapons.rows };
}

// ---------- Saving ----------
// A story is always saved whole: the parent, then its children are replaced (old ones deleted, the form's ones added).
// All in one transaction: BEGIN … COMMIT, and if anything fails, ROLLBACK = nothing is saved (no half story).

export async function insert(input: HistoryInput, adminId: number): Promise<number> {
  return inTransaction(async (client) => {
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO history_events (title, summary, why, language, country_code, label_geom, starts_at, ends_at,
                                   time_label, sources, cover_image_id, status, published_at, created_by)
       VALUES ($1, $2, $3, $4, $5, ${POINT('$6', '$7')}, $8, $9, $10, $11, $12, $13::varchar,
               CASE WHEN $13::varchar = 'published' THEN now() END, $14)
       RETURNING id`,
      [...parentValues(input), adminId],
    );
    await saveChildren(client, rows[0].id, input);
    return rows[0].id;
  });
}

// Returns false when there is no story with this id
export async function update(id: number, input: HistoryInput): Promise<boolean> {
  return inTransaction(async (client) => {
    const result = await client.query(
      `UPDATE history_events
          SET title = $1, summary = $2, why = $3, language = $4, country_code = $5, label_geom = ${POINT('$6', '$7')},
              starts_at = $8, ends_at = $9, time_label = $10, sources = $11, cover_image_id = $12, status = $13::varchar,
              published_at = CASE WHEN $13::varchar = 'published' AND published_at IS NULL THEN now() ELSE published_at END
        WHERE id = $14`,
      [...parentValues(input), id],
    );
    if (result.rowCount === 0) return false;
    // Replace the children: simpler than finding which step changed, and the form always sends them all
    await client.query('DELETE FROM history_steps WHERE event_id = $1', [id]);
    await client.query('DELETE FROM history_movers WHERE event_id = $1', [id]);
    await client.query('DELETE FROM history_weapons WHERE event_id = $1', [id]);
    await saveChildren(client, id, input);
    return true;
  });
}

// Its steps, movers and weapons are deleted with it (ON DELETE CASCADE)
export async function deleteById(id: number): Promise<number> {
  const result = await db.query('DELETE FROM history_events WHERE id = $1', [id]);
  return result.rowCount ?? 0;
}

// The ids that exist out of the ones asked (to check weapons before saving)
export async function existingWeaponIds(ids: number[]): Promise<Set<number>> {
  const { rows } = await db.query<{ id: number }>('SELECT id FROM weapons WHERE id = ANY($1::int[])', [ids]);
  return new Set(rows.map((r) => r.id));
}

// $1…$13 of the parent, the same order in insert and update
function parentValues(input: HistoryInput) {
  return [
    input.title, input.summary, input.why, input.language, input.countryCode, input.labelLng, input.labelLat,
    input.startsAt, input.endsAt, input.timeLabel, input.sources, input.coverImageId, input.status,
  ];
}

async function saveChildren(client: PoolClient, eventId: number, input: HistoryInput) {
  for (const s of input.steps) {
    await client.query(
      `INSERT INTO history_steps (event_id, happens_at, title, body, image_id, source, camera_geom, camera_zoom)
       VALUES ($1, $2, $3, $4, $5, $6,
               CASE WHEN $7::float8 IS NULL THEN NULL ELSE ${POINT('$7', '$8')} END, $9)`,
      [eventId, s.happensAt, s.title, s.body, s.imageId, s.source, s.camera?.lng ?? null, s.camera?.lat ?? null, s.camera?.zoom ?? null],
    );
  }
  for (const m of input.movers) {
    await client.query(
      `INSERT INTO history_movers (event_id, kind, label, from_geom, to_geom, departs_at, arrives_at, approximate, weapon_id)
       VALUES ($1, $2, $3, ${POINT('$4', '$5')}, ${POINT('$6', '$7')}, $8, $9, $10, $11)`,
      [eventId, m.kind, m.label, m.fromLng, m.fromLat, m.toLng, m.toLat, m.departsAt, m.arrivesAt, m.approximate, m.weaponId],
    );
  }
  for (const w of input.weapons) {
    await client.query('INSERT INTO history_weapons (event_id, weapon_id, note) VALUES ($1, $2, $3)', [eventId, w.weaponId, w.note]);
  }
}

// Runs work inside BEGIN … COMMIT on one connection; any error → ROLLBACK and the error goes on
async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release(); // give the connection back to the pool
  }
}