// landFires: SQL queries only.
import { db } from '../config/db';
import { CELL_DEGREES, KEEP_DAYS, KEEP_HOURS, MAX_DOTS, SHOW_HOURS, STEADY_DAYS, STEADY_WINDOW_DAYS } from '../config/landFires';
import type { Hotspot } from '../types/seaFires.types';

// The passes already saved: "satellite|time" of the last DAYS_TO_READ days. FIRMS sends whole passes,
// so a pass already here is skipped before the (slower) country lookup.
export async function savedPasses(): Promise<Set<string>> {
  const { rows } = await db.query<{ k: string }>(
    `SELECT DISTINCT satellite || '|' || to_char(detected_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI') AS k
       FROM land_hotspots WHERE detected_at > now() - interval '3 days'`,
  );
  return new Set(rows.map((r) => r.k));
}

// Saves the hotspots that are on land (inside a country), with that country. Returns how many were new.
export async function insertHotspots(hotspots: Hotspot[]): Promise<number> {
  let added = 0;
  for (let i = 0; i < hotspots.length; i += 5000) {
    const part = hotspots.slice(i, i + 5000);
    const { rowCount } = await db.query(
      `INSERT INTO land_hotspots (country_code, lat, lng, detected_at, satellite, frp, confidence, cell_x, cell_y)
       SELECT b.code, p.lat, p.lng, p.t, p.sat, p.frp, p.conf, floor(p.lng / $7)::int, floor(p.lat / $7)::int
         FROM unnest($1::float8[], $2::float8[], $3::timestamptz[], $4::text[], $5::real[], $6::text[]) AS p(lng, lat, t, sat, frp, conf)
         JOIN LATERAL (
           SELECT code FROM fire_borders b
            WHERE ST_Intersects(b.geom, ST_SetSRID(ST_MakePoint(p.lng, p.lat), 4326))
            LIMIT 1
         ) b ON true
       ON CONFLICT ON CONSTRAINT uq_land_hotspots DO NOTHING`,
      [
        part.map((h) => h.lng),
        part.map((h) => h.lat),
        part.map((h) => h.detectedAt.toISOString()),
        part.map((h) => h.satellite),
        part.map((h) => h.frp),
        part.map((h) => h.confidence),
        CELL_DEGREES,
      ],
    );
    added += rowCount ?? 0;
  }
  return added;
}

// After a check: notes each square's days with heat, works out the squares that burn all the time,
// and deletes what is too old. One transaction, so the map never sees a half-done list.
export async function afterCheck(): Promise<void> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO land_fire_days (cell_x, cell_y, day)
       SELECT DISTINCT cell_x, cell_y, (detected_at AT TIME ZONE 'UTC')::date FROM land_hotspots
       ON CONFLICT DO NOTHING`,
    );
    await client.query(`DELETE FROM land_fire_days WHERE day < current_date - $1::int`, [KEEP_DAYS]);
    await client.query('DELETE FROM land_steady_cells');
    await client.query(
      `INSERT INTO land_steady_cells (cell_x, cell_y)
       SELECT d.cell_x + dx, d.cell_y + dy
         FROM land_fire_days d, generate_series(-1, 1) dx, generate_series(-1, 1) dy
        WHERE d.day > current_date - $1::int
        GROUP BY 1, 2 HAVING count(DISTINCT d.day) >= $2`,
      [STEADY_WINDOW_DAYS, STEADY_DAYS],
    );
    await client.query(`DELETE FROM land_hotspots WHERE detected_at < now() - $1 * interval '1 hour'`, [KEEP_HOURS]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export interface FireDot {
  lng: number;
  lat: number;
  country: string;
  n: number; // how many hotspots this dot stands for (1 = one hotspot)
  at: string; // the latest one's time
  sat: string | null; // only for one hotspot
  frp: number | null;
  conf: string | null;
}

// The hotspots shown now (last SHOW_HOURS, without the places that burn all the time), inside the box.
// group = null: each one on its own. group = a size in degrees: one dot per square of that size and country.
export async function findDots(box: [number, number, number, number], group: number | null): Promise<FireDot[]> {
  const [west, south, east, north] = box;
  const where = `h.detected_at > now() - $5 * interval '1 hour'
      AND h.lng BETWEEN $1 AND $3 AND h.lat BETWEEN $2 AND $4
      AND NOT EXISTS (SELECT 1 FROM land_steady_cells s WHERE s.cell_x = h.cell_x AND s.cell_y = h.cell_y)`;
  if (group === null) {
    const { rows } = await db.query<FireDot>(
      `SELECT h.lng, h.lat, trim(h.country_code) AS country, 1 AS n, h.detected_at AS at, h.satellite AS sat, h.frp, h.confidence AS conf
         FROM land_hotspots h WHERE ${where}
        ORDER BY h.detected_at DESC LIMIT ${MAX_DOTS}`,
      [west, south, east, north, SHOW_HOURS],
    );
    return rows;
  }
  // The dot sits on the middle of its hotspots, not the square's corner, so it stays on land
  const { rows } = await db.query<FireDot>(
    `SELECT avg(h.lng) AS lng, avg(h.lat) AS lat, trim(h.country_code) AS country, count(*)::int AS n, max(h.detected_at) AS at,
            NULL AS sat, max(h.frp) AS frp, NULL AS conf
       FROM land_hotspots h WHERE ${where}
      GROUP BY floor(h.lng / $6), floor(h.lat / $6), h.country_code
      ORDER BY n DESC LIMIT ${MAX_DOTS}`,
    [west, south, east, north, SHOW_HOURS, group],
  );
  return rows;
}
