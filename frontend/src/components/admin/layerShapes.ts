// layerShapes.ts: Small helpers for frontline layers in the admin: how big its areas are,
// a little drawing of its shapes for the Frontlines cards, and what was gained or lost between two versions.
import area from '@turf/area'
import difference from '@turf/difference'
import union from '@turf/union'
import { featureCollection } from '@turf/helpers'
import type { Feature, MultiPolygon, Polygon, Position } from 'geojson'

type Area = Feature<Polygon | MultiPolygon>

const isArea = (f: Feature): f is Area => f.geometry?.type === 'Polygon' || f.geometry?.type === 'MultiPolygon'

// The areas added up, in km² (lines and icons count 0). Overlapping areas count twice, as on the backend.
export function areaKm2(features: Feature[]): number {
  return features.filter(isArea).reduce((sum, f) => sum + area(f), 0) / 1e6
}

// "+18 km²", "−3.2 km²", "0 km²"
export function signedKm2(n: number): string {
  if (Math.abs(n) < 0.05) return '0 km²'
  const abs = Math.abs(n)
  const text = abs >= 100 ? Math.round(abs).toLocaleString('en-GB') : abs.toFixed(1).replace(/\.0$/, '')
  return `${n > 0 ? '+' : '−'}${text} km²`
}

export const km2 = (n: number) => `${n >= 100 ? Math.round(n).toLocaleString('en-GB') : n.toFixed(1).replace(/\.0$/, '')} km²`

// All the areas merged into one shape (null = no areas, or shapes the merge can't read)
function merged(features: Feature[]): Area | null {
  const areas = features.filter(isArea)
  if (areas.length === 0) return null
  if (areas.length === 1) return areas[0]
  try {
    return union(featureCollection(areas)) as Area | null
  } catch {
    return null
  }
}

// What the newer version covers that the older one didn't (gained), and the other way round (lost)
export function changeBetween(older: Feature[], newer: Feature[]): { gained: Area | null; lost: Area | null; gainedKm2: number; lostKm2: number } {
  const a = merged(older)
  const b = merged(newer)
  const diff = (x: Area | null, y: Area | null): Area | null => {
    if (!x) return null
    if (!y) return x
    try {
      return difference(featureCollection([x, y])) as Area | null
    } catch {
      return null
    }
  }
  const gained = diff(b, a)
  const lost = diff(a, b)
  return { gained, lost, gainedKm2: gained ? area(gained) / 1e6 : 0, lostKm2: lost ? area(lost) / 1e6 : 0 }
}

// ---------- A small drawing of a layer (SVG), for the cards ----------

export interface ThumbPath {
  d: string
  kind: 'area' | 'line' | 'point'
  color: string
  cx?: number
  cy?: number
}

// The shapes, fitted into a w × h box (longitude squeezed by cos(latitude), so the shapes keep their look)
export function thumbnail(features: Feature[], fallbackColor: string, w = 200, h = 110, pad = 8): ThumbPath[] {
  const all: Position[] = []
  const collect = (c: unknown): void => {
    if (Array.isArray(c) && typeof c[0] === 'number') all.push(c as Position)
    else if (Array.isArray(c)) c.forEach(collect)
  }
  features.forEach((f) => f.geometry && 'coordinates' in f.geometry && collect(f.geometry.coordinates))
  if (all.length === 0) return []

  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of all) {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  const k = Math.cos((((minY + maxY) / 2) * Math.PI) / 180)
  const spanX = Math.max((maxX - minX) * k, 1e-6)
  const spanY = Math.max(maxY - minY, 1e-6)
  const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanY)
  const offX = (w - spanX * scale) / 2
  const offY = (h - spanY * scale) / 2
  const px = ([x, y]: Position) => `${(offX + (x - minX) * k * scale).toFixed(1)},${(offY + (maxY - y) * scale).toFixed(1)}`

  const ring = (r: Position[]) => `M${r.map(px).join('L')}Z`
  const out: ThumbPath[] = []
  for (const f of features) {
    const g = f.geometry
    const p = (f.properties ?? {}) as Record<string, unknown>
    const color = String(p.fill ?? p.stroke ?? fallbackColor)
    if (!g) continue
    if (g.type === 'Polygon') out.push({ d: g.coordinates.map(ring).join(''), kind: 'area', color })
    else if (g.type === 'MultiPolygon') out.push({ d: g.coordinates.map((poly) => poly.map(ring).join('')).join(''), kind: 'area', color })
    else if (g.type === 'LineString') out.push({ d: `M${g.coordinates.map(px).join('L')}`, kind: 'line', color: String(p.stroke ?? fallbackColor) })
    else if (g.type === 'MultiLineString') out.push({ d: g.coordinates.map((l) => `M${l.map(px).join('L')}`).join(''), kind: 'line', color: String(p.stroke ?? fallbackColor) })
    else if (g.type === 'Point') {
      const [cx, cy] = px(g.coordinates).split(',').map(Number)
      out.push({ d: '', kind: 'point', color: fallbackColor, cx, cy })
    }
  }
  // At most 400 shapes in a small drawing: enough to recognise it, light for the page
  return out.slice(0, 400)
}
