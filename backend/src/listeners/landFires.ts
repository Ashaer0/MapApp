// Every 30 minutes: asks NASA FIRMS for the hot spots seen by satellite over the land areas (config/landFires.ts)
// and saves those inside a country the site covers. The map shows them as a layer (GET /api/fires).
// Uses the same FIRMS_MAP_KEY as the sea fires. Without it, it stays off.
import { CHECK_EVERY_MINUTES, DAYS_TO_READ, FIRST_RUN_DAYS, KEEP_DAYS, LAND_AREAS } from '../config/landFires';
import { FIRMS_SOURCES } from '../config/seaFires';
import * as repo from '../repositories/landFires.repository';
import { readFirmsCsv } from '../utils/firmsCsv';
import type { Hotspot } from '../types/seaFires.types';

const FIRMS_API = 'https://firms.modaps.eosdis.nasa.gov/api/area/csv';
let running = false;

async function fetchHotspots(key: string, source: string, box: number[], days: number): Promise<Hotspot[]> {
  const res = await fetch(`${FIRMS_API}/${key}/${source}/${box.join(',')}/${days}`, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) {
    const why = (await res.text()).replaceAll(key, '<key>').slice(0, 200).trim(); // the key never goes in a log
    throw new Error(`HTTP ${res.status}: ${why}`);
  }
  return readFirmsCsv(await res.text(), source);
}

async function checkLand(key: string) {
  if (running) return;
  running = true;
  try {
    for (const area of LAND_AREAS) {
      const days = (await repo.isEmptyIn(area.box)) ? FIRST_RUN_DAYS : DAYS_TO_READ;
      const hotspots: Hotspot[] = [];
      for (const source of FIRMS_SOURCES) {
        try {
          hotspots.push(...(await fetchHotspots(key, source, area.box, days)));
        } catch (err: any) {
          console.error(`Land fires: could not read ${source} for ${area.name}:`, err.message);
        }
      }
      const added = await repo.insertHotspots(hotspots);
      if (added > 0) console.log(`Land fires: ${added} new hot spot(s) in ${area.name}`);
    }
    await repo.deleteOlderThan(KEEP_DAYS);
  } catch (err: any) {
    console.error('Land fires: check failed:', err.message);
  } finally {
    running = false;
  }
}

export function startLandFires() {
  const key = process.env.FIRMS_MAP_KEY;
  if (!key) {
    console.log('Land fires: off (no FIRMS_MAP_KEY in .env)');
    return;
  }
  console.log(`Land fires: checking ${LAND_AREAS.length} areas every ${CHECK_EVERY_MINUTES} min`);
  // A few minutes after the sea check, so the two don't ask FIRMS at the same moment
  setTimeout(() => {
    checkLand(key);
    setInterval(() => checkLand(key), CHECK_EVERY_MINUTES * 60 * 1000);
  }, 2 * 60 * 1000);
}
