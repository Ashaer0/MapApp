import { Router } from 'express';
import { findDots } from '../repositories/landFires.repository';
import { GROUP_DEGREES, MAX_GROUPED_ZOOM, WORLD_UP_TO_ZOOM } from '../config/landFires';

// GET /api/fires?z=3                      → the whole world's fire hotspots on land (last 24 h), grouped for this zoom
// GET /api/fires?z=8&bbox=30,40,40,50     → only inside the box (west,south,east,north, multiples of 10°)
// As GeoJSON points; "n" says how many hotspots a dot stands for. Kept in memory 5 minutes.
export const firesRoutes = Router();

const cache = new Map<string, { at: number; body: string }>();
const KEEP_MS = 5 * 60 * 1000;
const round = (n: number) => Math.round(n * 1e4) / 1e4; // ~10 m: plenty for a 375 m satellite pixel

firesRoutes.get('/', async (req, res, next) => {
  try {
    const z = Math.min(Math.max(Math.floor(Number(req.query.z) || 0), 0), 22);
    let box: [number, number, number, number] = [-180, -90, 180, 90];
    if (z > WORLD_UP_TO_ZOOM) {
      const parts = String(req.query.bbox ?? '').split(',').map(Number);
      const ok = parts.length === 4 && parts.every((n) => Number.isFinite(n) && n % 10 === 0) && parts[0] < parts[2] && parts[1] < parts[3];
      if (!ok || parts[2] - parts[0] > 120 || parts[3] - parts[1] > 90) return res.status(400).json({ message: 'bbox: west,south,east,north in multiples of 10°, at most 120° × 90°' });
      box = [Math.max(parts[0], -180), Math.max(parts[1], -90), Math.min(parts[2], 180), Math.min(parts[3], 90)];
    }
    const group = z > MAX_GROUPED_ZOOM ? null : GROUP_DEGREES[z];
    const key = `${group}|${box.join(',')}`;
    let hit = cache.get(key);
    if (!hit || Date.now() - hit.at > KEEP_MS) {
      const dots = await findDots(box, group);
      const body = JSON.stringify({
        type: 'FeatureCollection',
        features: dots.map((d) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [round(Number(d.lng)), round(Number(d.lat))] },
          // Short: only what the map uses, empty ones left out, the time to the minute
          properties: {
            country: d.country,
            n: d.n,
            at: new Date(d.at).toISOString().slice(0, 16) + 'Z',
            ...(d.frp !== null ? { frp: Math.round(Number(d.frp) * 10) / 10 } : {}),
            ...(d.sat ? { sat: d.sat, conf: d.conf } : {}),
          },
        })),
      });
      hit = { at: Date.now(), body };
      cache.set(key, hit);
      if (cache.size > 500) cache.delete(cache.keys().next().value!); // the oldest goes
    }
    res.type('json').set('Cache-Control', 'public, max-age=300').send(hit.body);
  } catch (err) {
    next(err);
  }
});
