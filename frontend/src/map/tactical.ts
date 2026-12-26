// Tactical graphics: lines of a frontline layer that are military drawings (property "tactical").
//   axis     — axis of advance: drawn as a wide arrow along the line (width "axis-width" km)
//   phase    — phase line: the line, with "PL <name>" at both ends
//   boundary — boundary between units: a dashed line with the units' size mark (XX = division…) in the middle
// The map draws extra shapes for them (built here); the saved line itself stays a normal line.
import type { Feature, Position } from 'geojson'
import { echelonMark } from './milsymbols'

export const TACTICAL_TYPES = [
  { value: '', label: 'Normal line' },
  { value: 'axis', label: 'Axis of advance (wide arrow)' },
  { value: 'phase', label: 'Phase line (PL)' },
  { value: 'boundary', label: 'Boundary between units' },
]

// lng/lat ↔ meters around a point (flat, good enough for the length of one front)
function projector(origin: Position) {
  const kx = Math.cos((origin[1] * Math.PI) / 180) * 111_320
  const ky = 110_540
  return {
    toXY: (p: Position): [number, number] => [(p[0] - origin[0]) * kx, (p[1] - origin[1]) * ky],
    toLngLat: (p: [number, number]): Position => [origin[0] + p[0] / kx, origin[1] + p[1] / ky],
  }
}

// The outline of a wide arrow along a line: the body is widthKm wide, the head twice as wide
export function axisPolygon(line: Position[], widthKm: number): Position[][] | null {
  const clean = line.filter((p, i) => i === 0 || p[0] !== line[i - 1][0] || p[1] !== line[i - 1][1])
  if (clean.length < 2) return null
  const { toXY, toLngLat } = projector(clean[0])
  const pts = clean.map(toXY)
  const half = (widthKm * 1000) / 2

  // Where the head starts: one head length before the end, measured along the line
  const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]))
  const total = seg.reduce((a, b) => a + b, 0)
  if (total === 0) return null
  const headLen = Math.min(half * 3, total * 0.5)
  let remaining = total - headLen
  const body: [number, number][] = [pts[0]]
  for (let i = 0; i < seg.length; i++) {
    if (remaining > seg[i]) {
      body.push(pts[i + 1])
      remaining -= seg[i]
    } else {
      const t = seg[i] === 0 ? 0 : remaining / seg[i]
      body.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t])
      break
    }
  }
  const tip = pts[pts.length - 1]

  // Normal (left) of each piece, and at each corner their average, made longer at sharp bends (miter, capped)
  const normal = (a: [number, number], b: [number, number]): [number, number] => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [-(b[1] - a[1]) / len, (b[0] - a[0]) / len]
  }
  const pieces = body.length > 1 ? body.slice(1).map((p, i) => normal(body[i], p)) : [normal(body[0], tip)]
  const corner = (i: number): [number, number] => {
    const a = pieces[Math.max(0, i - 1)]
    const b = pieces[Math.min(pieces.length - 1, i)]
    const n: [number, number] = [a[0] + b[0], a[1] + b[1]]
    const len = Math.hypot(n[0], n[1]) || 1
    const dot = (n[0] / len) * b[0] + (n[1] / len) * b[1]
    const k = Math.min(1 / Math.max(dot, 0.3), 3)
    return [(n[0] / len) * k, (n[1] / len) * k]
  }
  const left = body.map((p, i) => [p[0] + corner(i)[0] * half, p[1] + corner(i)[1] * half] as [number, number])
  const right = body.map((p, i) => [p[0] - corner(i)[0] * half, p[1] - corner(i)[1] * half] as [number, number])

  const end = body[body.length - 1]
  const n = normal(end, tip)
  const wingL: [number, number] = [end[0] + n[0] * half * 2, end[1] + n[1] * half * 2]
  const wingR: [number, number] = [end[0] - n[0] * half * 2, end[1] - n[1] * half * 2]

  const ring = [...left, wingL, tip, wingR, ...right.reverse(), left[0]].map(toLngLat)
  return [ring]
}

function linesOf(f: Feature): Position[][] {
  const g = f.geometry
  return g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []
}

// The extra shapes the map draws for the tactical lines of these features
export function tacticalShapes(features: Feature[]): Feature[] {
  const result: Feature[] = []
  for (const f of features) {
    const p = f.properties ?? {}
    const kind = p.tactical
    if (!kind) continue
    const color = p.stroke ?? '#e5484d'
    for (const line of linesOf(f)) {
      if (line.length < 2) continue
      if (kind === 'axis') {
        const coords = axisPolygon(line, typeof p['axis-width'] === 'number' ? p['axis-width'] : 3)
        if (coords)
          result.push({
            type: 'Feature',
            geometry: { type: 'Polygon', coordinates: coords },
            properties: { ...p, tactical: null, fill: color, stroke: color, 'fill-opacity': 0.3, 'stroke-width': 2, axisShape: true },
          })
      } else if (kind === 'phase') {
        const text = `PL ${p.name ?? ''}`.trim()
        for (const at of [line[0], line[line.length - 1]]) {
          result.push({ type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties: { tacticalLabel: text, color } })
        }
      } else if (kind === 'boundary') {
        const mark = echelonMark(p.echelon ?? '')
        if (mark) {
          const mid = line[Math.floor((line.length - 1) / 2)]
          const next = line[Math.floor((line.length - 1) / 2) + 1]
          const at = [(mid[0] + next[0]) / 2, (mid[1] + next[1]) / 2]
          result.push({ type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties: { tacticalLabel: mark, color } })
        }
      }
    }
  }
  return result
}
