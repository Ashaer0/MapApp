import { Router } from 'express';
import { findRecent } from '../repositories/landFires.repository';
import { MAX_HOURS } from '../config/landFires';

// GET /api/fires → the fire hotspots on land seen by satellite in the last 24 hours (?hours=1…24 for fewer), as GeoJSON points.
// Kept in memory for 5 minutes (FIRMS adds new passes only every few hours, and the list can be long).
export const firesRoutes = Router();

const cache = new Map<number, { at: number; body: string }>();
const KEEP_MS = 5 * 60 * 1000;

firesRoutes.get('/', async (req, res, next) => {
  try {
    const asked = Number(req.query.hours);
    const hours = Number.isFinite(asked) ? Math.min(Math.max(Math.round(asked), 1), MAX_HOURS) : MAX_HOURS;
    let hit = cache.get(hours);
    if (!hit || Date.now() - hit.at > KEEP_MS) {
      const rows = await findRecent(hours);
      const round = (n: number) => Math.round(n * 1e4) / 1e4; // ~10 m: plenty for a 375 m satellite pixel
      const body = JSON.stringify({
        type: 'FeatureCollection',
        features: rows.map((r) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [round(r.lng), round(r.lat)] },
          properties: { country: r.country_code.trim(), at: new Date(r.detected_at).toISOString(), sat: r.satellite, frp: r.frp, conf: r.confidence },
        })),
      });
      hit = { at: Date.now(), body };
      cache.set(hours, hit);
    }
    res.type('json').set('Cache-Control', 'public, max-age=300').send(hit.body);
  } catch (err) {
    next(err);
  }
});
