// Fills the fire_borders table with every country of the world, so the fire hotspot check knows
// which country each hotspot is in (and that it is on land). Run it once per database:
//   npm run import:fire-borders
//   npm run import:fire-borders -- path/to/borders.json     (another file)
// Safe to run again: it starts from empty.
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { db } from '../src/config/db';

// The same file the frontend draws the borders with: one feature per country, { code: "YE" }
const file = process.argv[2] ?? '../frontend/public/borders.json';

async function main() {
  const geojson = JSON.parse(readFileSync(file, 'utf8'));
  await db.query('TRUNCATE fire_borders');
  let countries = 0;
  let pieces = 0;
  for (const feature of geojson.features) {
    const code = String(feature.properties?.code ?? '').toUpperCase();
    if (!/^[A-Z]{2}$/.test(code) || !feature.geometry) continue;
    // A country across the date line (Fiji, the east of Russia) has points at -179 and +179 in one shape: read as is,
    // it would become a strip around the whole world. ST_ShiftLongitude puts it in 0…360 (one piece), then
    // ST_WrapX cuts it at 180 and moves the part past 180 back to -180.
    // ST_Subdivide cuts each country into pieces of at most 128 points, so the index finds a point's piece fast.
    const { rowCount } = await db.query(
      `WITH raw AS (SELECT ST_SetSRID(ST_GeomFromGeoJSON($2), 4326) AS g),
            fixed AS (SELECT CASE WHEN ST_XMax(g) - ST_XMin(g) > 180 THEN ST_WrapX(ST_ShiftLongitude(g), 180, -360) ELSE g END AS g FROM raw)
       INSERT INTO fire_borders (code, geom)
       SELECT $1, (ST_Dump(ST_Subdivide(ST_CollectionExtract(ST_MakeValid(g), 3), 128))).geom FROM fixed`,
      [code, JSON.stringify(feature.geometry)],
    );
    countries++;
    pieces += rowCount ?? 0;
  }
  await db.query('ANALYZE fire_borders');
  console.log(`Fire borders saved: ${countries} countries in ${pieces} pieces.`);
  await db.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
