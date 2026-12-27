// landFires: SQL queries only.
import { db } from '../config/db';
import { CELL_DEGREES, STEADY_DAYS, STEADY_WINDOW_DAYS } from '../config/landFires';
import type { Hotspot } from '../types/seaFires.types';

// True if no hot spot was ever saved inside this box: that area's first run reads more days, to learn
export async function isEmptyIn(box: [number, number, number, number]): Promise<boolean> {
  const [west, south, east, north] = box;
  const { rows } = await db.query('SELECT 1 FROM land_hotspots WHERE lng BETWEEN $1 AND $3 AND lat BETWEEN $2 AND $4 LIMIT 1', [west, south, east, north]);
  return rows.length === 0;
}

// Saves the hot spots that are inside a country the site covers, with that country. One query per 2000 spots.
// A spot already saved (the same pass read again) is skipped. Returns how many were new.
export async function insertHotspots(hotspots: Hotspot[]): Promise<number> {
  let added = 0;
  for (let i = 0; i < hotspots.length; i += 2000) {
    const part = hotspots.slice(i, i + 2000);
    const { rowCount } = await db.query(
      `INSERT INTO land_hotspots (country_code, lat, lng, detected_at, satellite, frp, confidence, cell_x, cell_y)
       SELECT b.code, p.lat, p.lng, p.t, p.sat, p.frp, p.conf, floor(p.lng / $7)::int, floor(p.lat / $7)::int
         FROM unnest($1::float8[], $2::float8[], $3::timestamptz[], $4::text[], $5::real[], $6::text[]) AS p(lng, lat, t, sat, frp, conf)
         JOIN LATERAL (
           SELECT code FROM country_borders b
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

export async function deleteOlderThan(days: number): Promise<number> {
  const { rowCount } = await db.query("DELETE FROM land_hotspots WHERE detected_at < now() - $1 * interval '1 day'", [days]);
  return rowCount ?? 0;
}

export interface LandFireRow {
  lng: number;
  lat: number;
  country_code: string;
  detected_at: string;
  satellite: string;
  frp: number | null;
  confidence: string;
}

// The hot spots of the last `hours`, without the places that burn on many days (gas flares, factories…)
export async function findRecent(hours: number): Promise<LandFireRow[]> {
  const { rows } = await db.query<LandFireRow>(
    `WITH days AS (               -- each square's days with heat in the last week
       SELECT DISTINCT cell_x, cell_y, (detected_at AT TIME ZONE 'UTC')::date AS day
         FROM land_hotspots WHERE detected_at > now() - $2 * interval '1 day'
     ), steady AS (               -- squares whose 3×3 neighbourhood had heat on STEADY_DAYS days or more
       SELECT d.cell_x + dx AS cell_x, d.cell_y + dy AS cell_y
         FROM days d, generate_series(-1, 1) dx, generate_series(-1, 1) dy
        GROUP BY 1, 2 HAVING count(DISTINCT d.day) >= $3
     )
     SELECT h.lng, h.lat, h.country_code, h.detected_at, h.satellite, h.frp, h.confidence
       FROM land_hotspots h
       LEFT JOIN steady s ON s.cell_x = h.cell_x AND s.cell_y = h.cell_y
      WHERE h.detected_at > now() - $1 * interval '1 hour' AND s.cell_x IS NULL
      ORDER BY h.detected_at`,
    [hours, STEADY_WINDOW_DAYS, STEADY_DAYS],
  );
  return rows;
}
