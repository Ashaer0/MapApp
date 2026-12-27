// Every hour: asks NASA FIRMS for the hotspots the three VIIRS satellites saw over the whole world,
// and saves those on land (inside a country), with that country. The map shows them (GET /api/fires).
// Uses the same FIRMS_MAP_KEY as the sea fires. Without it, it stays off.
import { CHECK_EVERY_MINUTES, DAYS_TO_READ } from '../config/landFires';
import { FIRMS_SOURCES } from '../config/seaFires';
import * as repo from '../repositories/landFires.repository';
import { readFirmsCsv } from '../utils/firmsCsv';

const FIRMS_API = 'https://firms.modaps.eosdis.nasa.gov/api/area/csv';
let running = false;

const passKey = (satellite: string, at: Date) => `${satellite}|${at.toISOString().slice(0, 16)}`;

async function checkWorld(key: string) {
  if (running) return;
  running = true;
  try {
    const saved = await repo.savedPasses();
    let added = 0;
    // One satellite at a time: a day of the whole world is a few MB of text each
    for (const source of FIRMS_SOURCES) {
      try {
        const res = await fetch(`${FIRMS_API}/${key}/${source}/world/${DAYS_TO_READ}`, { signal: AbortSignal.timeout(180_000) });
        if (!res.ok) {
          const why = (await res.text()).replaceAll(key, '<key>').slice(0, 200).trim(); // the key never goes in a log
          throw new Error(`HTTP ${res.status}: ${why}`);
        }
        const hotspots = readFirmsCsv(await res.text(), source).filter((h) => !saved.has(passKey(source, h.detectedAt)));
        added += await repo.insertHotspots(hotspots);
      } catch (err: any) {
        console.error(`Fire hotspots (land): could not read ${source}:`, err.message);
      }
    }
    await repo.afterCheck();
    if (added > 0) console.log(`Fire hotspots (land): ${added} new`);
  } catch (err: any) {
    console.error('Fire hotspots (land): check failed:', err.message);
  } finally {
    running = false;
  }
}

export function startLandFires() {
  const key = process.env.FIRMS_MAP_KEY;
  if (!key) {
    console.log('Fire hotspots (land): off (no FIRMS_MAP_KEY in .env)');
    return;
  }
  console.log(`Fire hotspots (land): checking the whole world every ${CHECK_EVERY_MINUTES} min`);
  // A few minutes after the sea check, so the two don't ask FIRMS at the same moment
  setTimeout(() => {
    checkWorld(key);
    setInterval(() => checkWorld(key), CHECK_EVERY_MINUTES * 60 * 1000);
  }, 2 * 60 * 1000);
}
