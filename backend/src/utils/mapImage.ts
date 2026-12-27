import { Resvg } from '@resvg/resvg-js';
import type { Feature, FeatureCollection, Position } from 'geojson';

// The picture shown when a map's link is pasted in X, Facebook, Telegram, WhatsApp…: its shapes on a dark
// background, 1200×630 (the size they all use). No map tiles and no text, so it needs no fonts on the server.
const W = 1200;
const H = 630;
const PAD = 70;

const esc = (v: unknown, fallback: string) => {
  const s = typeof v === 'string' ? v : fallback;
  return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : fallback; // only colors like #e5484d get into the picture
};

function points(features: Feature[]): Position[] {
  const all: Position[] = [];
  for (const f of features) {
    const g = f.geometry;
    if (!g) continue;
    if (g.type === 'Point') all.push(g.coordinates);
    else if (g.type === 'LineString') all.push(...g.coordinates);
    else if (g.type === 'Polygon') all.push(...g.coordinates[0]);
  }
  return all.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
}

export function mapPictureSvg(data: FeatureCollection): string {
  const features = (data.features ?? []).slice(0, 2000);
  const all = points(features);
  const parts: string[] = [];
  // A faint grid, like map paper
  for (let x = 0; x <= W; x += 60) parts.push(`<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#ffffff" stroke-opacity="0.04"/>`);
  for (let y = 0; y <= H; y += 60) parts.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#ffffff" stroke-opacity="0.04"/>`);

  if (all.length) {
    // Fit the shapes in the picture; longitude squeezed by cos(latitude) so they keep their real shape
    const lats = all.map((p) => p[1]);
    const k = Math.cos((((Math.min(...lats) + Math.max(...lats)) / 2) * Math.PI) / 180);
    const xs = all.map((p) => p[0] * k);
    const ys = all.map((p) => -p[1]);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const scale = Math.min((W - 2 * PAD) / Math.max(maxX - minX, 1e-6), (H - 2 * PAD) / Math.max(maxY - minY, 1e-6), 20000);
    const ox = (W - (maxX - minX) * scale) / 2;
    const oy = (H - (maxY - minY) * scale) / 2;
    const pt = (p: Position) => `${((p[0] * k - minX) * scale + ox).toFixed(1)},${((-p[1] - minY) * scale + oy).toFixed(1)}`;

    // Areas first, then lines, then markers on top
    const order = (f: Feature) => (f.geometry?.type === 'Polygon' ? 0 : f.geometry?.type === 'LineString' ? 1 : 2);
    for (const f of [...features].sort((a, b) => order(a) - order(b))) {
      const p = f.properties ?? {};
      const g = f.geometry;
      if (!g) continue;
      const color = esc(p.stroke ?? p.fill, '#e5484d');
      if (g.type === 'Polygon') {
        const op = typeof p['fill-opacity'] === 'number' ? Math.min(Math.max(p['fill-opacity'], 0), 1) : 0.35;
        parts.push(`<polygon points="${g.coordinates[0].map(pt).join(' ')}" fill="${esc(p.fill, color)}" fill-opacity="${op}" stroke="${color}" stroke-width="3" stroke-linejoin="round"/>`);
      } else if (g.type === 'LineString') {
        const width = p.tactical === 'axis' ? 14 : 5;
        parts.push(`<polyline points="${g.coordinates.map(pt).join(' ')}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${p.tactical === 'boundary' ? ' stroke-dasharray="18 12"' : ''}/>`);
      } else if (g.type === 'Point') {
        const [cx, cy] = pt(g.coordinates).split(',');
        const fill = p.icon === 'text' ? '#ffffff' : p.icon === 'explosion' ? '#ffb224' : '#ff6a00';
        parts.push(`<circle cx="${cx}" cy="${cy}" r="9" fill="${fill}" stroke="#000" stroke-opacity="0.6" stroke-width="2"/>`);
      }
    }
  }
  // The site's mark in a corner (a red diamond)
  parts.push(`<polygon points="${W - 58},26 ${W - 40},44 ${W - 58},62 ${W - 76},44" fill="#c8102e"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#1b252b"/>${parts.join('')}</svg>`;
}

export function mapPicturePng(data: FeatureCollection): Buffer {
  return new Resvg(mapPictureSvg(data), { font: { loadSystemFonts: false } }).render().asPng();
}
