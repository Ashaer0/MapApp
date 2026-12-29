/* eslint-disable @typescript-eslint/no-explicit-any -- Turf wants one exact geometry type per function; these helpers accept any shape */
// GIS tools for the admin's map editor (like QGIS's Vector menu): pure geometry, no map and no React.
// Everything takes and returns GeoJSON features in lng/lat (EPSG:4326).
// The editor (Terra Draw) has no "Multi" shapes, so every result is a list of single Polygons / LineStrings / Points.
import type { Feature, FeatureCollection, Geometry, LineString, MultiPolygon, Point, Polygon, Position } from 'geojson'
import { area as turfArea } from '@turf/area'
import { length as turfLength } from '@turf/length'
import { buffer as turfBuffer } from '@turf/buffer'
import { union as turfUnion } from '@turf/union'
import { intersect as turfIntersect } from '@turf/intersect'
import { difference as turfDifference } from '@turf/difference'
import { convex } from '@turf/convex'
import { centroid } from '@turf/centroid'
import { simplify as turfSimplify } from '@turf/simplify'
import { transformRotate } from '@turf/transform-rotate'
import { transformScale } from '@turf/transform-scale'
import { booleanPointInPolygon } from '@turf/boolean-point-in-polygon'
import { default as unkinkPolygon } from '@turf/unkink-polygon'
import { cleanCoords } from '@turf/clean-coords'
import { rewind } from '@turf/rewind'
import { bearing as turfBearing } from '@turf/bearing'
import { featureCollection, polygon as turfPolygon } from '@turf/helpers'

export type Props = Record<string, any>
export type AnyFeature = Feature<Geometry, Props>
export type PolygonFeature = Feature<Polygon, Props>

const isPolygon = (f: AnyFeature): f is PolygonFeature => f.geometry?.type === 'Polygon'
const isLine = (f: AnyFeature): f is Feature<LineString, Props> => f.geometry?.type === 'LineString'

// A Polygon or MultiPolygon result → single polygons, each with the given properties
function splitParts(geometry: Polygon | MultiPolygon | null | undefined, props: Props): PolygonFeature[] {
  if (!geometry) return []
  const rings = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  return rings.map((coordinates) => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates }, properties: { ...props } }))
}

function polygonsOnly(features: AnyFeature[], min: number, what: string): PolygonFeature[] {
  const polys = features.filter(isPolygon)
  if (polys.length < min) throw new Error(`${what} needs at least ${min} area${min > 1 ? 's' : ''} picked`)
  return polys
}

// ---------- Geoprocessing ----------

// Union / Merge: picked areas become one (touching ones melt together)
export function unionAll(features: AnyFeature[]): PolygonFeature[] {
  const polys = polygonsOnly(features, 2, 'Merge')
  const result = turfUnion(featureCollection(polys))
  return splitParts(result?.geometry, polys[0].properties)
}

// Intersection: only the part every picked area covers
export function intersectAll(features: AnyFeature[]): PolygonFeature[] {
  const polys = polygonsOnly(features, 2, 'Intersection')
  const result = turfIntersect(featureCollection(polys))
  if (!result) throw new Error('These areas do not overlap')
  return splitParts(result.geometry, polys[0].properties)
}

// Difference: the first picked area minus all the others
export function differenceFirst(features: AnyFeature[]): PolygonFeature[] {
  const polys = polygonsOnly(features, 2, 'Difference')
  const result = turfDifference(featureCollection(polys))
  if (!result) throw new Error('Nothing is left: the other areas cover all of the first one')
  return splitParts(result.geometry, polys[0].properties)
}

// Clip: every picked shape cut to the last picked area (the "knife")
export function clipToLast(features: AnyFeature[]): PolygonFeature[] {
  const polys = polygonsOnly(features, 2, 'Clip')
  const knife = polys[polys.length - 1]
  return polys.slice(0, -1).flatMap((p) => splitParts(turfIntersect(featureCollection([p, knife]))?.geometry, p.properties))
}

// Dissolve: all areas of the same color melt into one area per color (the rest is kept as it is)
export function dissolveByColor(features: AnyFeature[]): { result: PolygonFeature[]; used: AnyFeature[] } {
  const groups = new Map<string, PolygonFeature[]>()
  for (const f of features.filter(isPolygon)) {
    const key = String(f.properties.fill ?? f.properties.stroke ?? '')
    groups.set(key, [...(groups.get(key) ?? []), f])
  }
  const result: PolygonFeature[] = []
  const used: AnyFeature[] = []
  for (const list of groups.values()) {
    if (list.length < 2) continue
    const merged = turfUnion(featureCollection(list))
    result.push(...splitParts(merged?.geometry, list[0].properties))
    used.push(...list)
  }
  return { result, used }
}

// Buffer: an area around each shape, km wide (a point → a circle, a line → a corridor, an area → a bigger area)
export function bufferAll(features: AnyFeature[], km: number): PolygonFeature[] {
  if (!(km > 0)) throw new Error('Choose a distance above 0 km')
  return features.flatMap((f) => {
    const b = turfBuffer(f as Feature<any>, km, { units: 'kilometers', steps: 16 })
    return splitParts(b?.geometry as Polygon | MultiPolygon, { name: `${f.properties.name ? `${f.properties.name} ` : ''}+${km} km` })
  })
}

// Convex hull: the smallest area around all picked shapes
export function hullAll(features: AnyFeature[]): PolygonFeature[] {
  if (features.length === 0) throw new Error('Pick shapes first')
  const hull = convex(featureCollection(features as Feature<any>[]))
  if (!hull) throw new Error('Need at least 3 different points')
  return splitParts(hull.geometry, { name: 'Convex hull' })
}

// Centroid: a point in the middle of each shape
export function centroidsOf(features: AnyFeature[]): Feature<Point, Props>[] {
  return features
    .filter((f) => f.geometry.type !== 'Point')
    .map((f) => ({ ...centroid(f as Feature<any>), properties: { icon: 'text', name: f.properties.name ? `${f.properties.name} (center)` : 'Center' } }))
}

// ---------- Editing ----------

// Rotate by degrees (clockwise) around the shape's center
export function rotate(f: AnyFeature, degrees: number): AnyFeature {
  return { ...transformRotate(f as Feature<any>, degrees), properties: f.properties }
}

// Scale: 2 = twice as big, 0.5 = half, around the shape's center
export function scale(f: AnyFeature, factor: number): AnyFeature {
  if (!(factor > 0)) throw new Error('The scale must be above 0')
  return { ...transformScale(f as Feature<any>, factor), properties: f.properties }
}

// A copy a little to the east, so it is not exactly on top of the first
export function duplicate(f: AnyFeature): AnyFeature {
  const shift = (p: Position): Position => [p[0] + 0.02, p[1]]
  const g = f.geometry
  const geometry: Geometry =
    g.type === 'Point'
      ? { type: 'Point', coordinates: shift(g.coordinates) }
      : g.type === 'LineString'
        ? { type: 'LineString', coordinates: g.coordinates.map(shift) }
        : g.type === 'Polygon'
          ? { type: 'Polygon', coordinates: g.coordinates.map((r) => r.map(shift)) }
          : g
  return { type: 'Feature', geometry, properties: { ...f.properties } }
}

// Simplify: fewer corners, tolerance in meters (corners closer than that to the line are dropped)
export function simplify(f: AnyFeature, meters: number): AnyFeature {
  if (f.geometry.type === 'Point') return f
  const tolerance = meters / 111_320 // meters → degrees (near enough for this purpose)
  return { ...turfSimplify(f as Feature<any>, { tolerance, highQuality: true }), properties: f.properties }
}

// Fix geometry: remove repeated corners, untangle a shape that crosses itself (→ several areas), right winding order
export function fix(f: AnyFeature): AnyFeature[] {
  const clean = cleanCoords(f as Feature<any>) as AnyFeature
  if (!isPolygon(clean)) return [{ ...clean, properties: f.properties }]
  let parts: PolygonFeature[]
  try {
    parts = unkinkPolygon(clean as Feature<Polygon>).features as PolygonFeature[]
  } catch {
    parts = [clean]
  }
  return parts.map((p) => ({ ...(rewind(p) as PolygonFeature), properties: { ...f.properties } }))
}

// Remove holes: keep only the outer border of an area
export function removeHoles(f: AnyFeature): AnyFeature {
  if (!isPolygon(f)) return f
  return { ...f, geometry: { type: 'Polygon', coordinates: [f.geometry.coordinates[0]] } }
}

// Split an area with a line drawn across it: the line cuts a 1 m wide gap
export function splitPolygon(poly: AnyFeature, line: AnyFeature): PolygonFeature[] {
  if (!isPolygon(poly)) throw new Error('Select an area to split')
  if (!isLine(line)) throw new Error('Draw a line across the area')
  const knife = turfBuffer(line as Feature<any>, 0.0005, { units: 'kilometers' })
  if (!knife) throw new Error('Could not use this line')
  const result = turfDifference(featureCollection([poly, knife as Feature<Polygon>]))
  const parts = splitParts(result?.geometry, poly.properties)
  if (parts.length < 2) throw new Error('The line must cross the whole area, from one side to the other')
  return parts
}

// ---------- Measuring ----------

export interface Measure {
  kind: 'area' | 'line' | 'point'
  areaKm2?: number
  perimeterKm?: number
  lengthKm?: number
  bearing?: number // lines: from the first point to the last, 0 = north, clockwise
  vertices: number
  center: [number, number] // lng, lat
}

export function measure(f: AnyFeature): Measure {
  const c = centroid(f as Feature<any>).geometry.coordinates as [number, number]
  const g = f.geometry
  if (g.type === 'Polygon') {
    return {
      kind: 'area',
      areaKm2: turfArea(f as Feature<any>) / 1e6,
      perimeterKm: turfLength({ type: 'Feature', geometry: { type: 'LineString', coordinates: g.coordinates[0] }, properties: {} }),
      vertices: g.coordinates[0].length - 1,
      center: c,
    }
  }
  if (g.type === 'LineString') {
    const first = g.coordinates[0]
    const last = g.coordinates[g.coordinates.length - 1]
    return {
      kind: 'line',
      lengthKm: turfLength(f as Feature<any>),
      bearing: (turfBearing(first, last) + 360) % 360,
      vertices: g.coordinates.length,
      center: c,
    }
  }
  return { kind: 'point', vertices: 1, center: c }
}

// Several shapes at once: their total
export function measureAll(features: AnyFeature[]) {
  let areaKm2 = 0
  let lengthKm = 0
  for (const f of features) {
    const m = measure(f)
    areaKm2 += m.areaKm2 ?? 0
    lengthKm += m.lengthKm ?? 0
  }
  return { areaKm2, lengthKm, count: features.length }
}

// Count points in polygon: how many of the given points are inside each area
export function countInside(areas: AnyFeature[], points: [number, number][]): { name: string; count: number }[] {
  return areas.filter(isPolygon).map((a, i) => ({
    name: a.properties.name || `Area ${i + 1}`,
    count: points.filter((p) => booleanPointInPolygon(p, a)).length,
  }))
}

// "3.4 km" / "120 km" / "1,250 km"
export function formatKm(km: number): string {
  return `${km < 10 ? km.toFixed(2) : Math.round(km).toLocaleString()} km`
}

// "0.52 km²" / "1,240 km²"
export function formatKm2(km2: number): string {
  return `${km2 < 10 ? km2.toFixed(2) : Math.round(km2).toLocaleString()} km²`
}

// "33.5132, 36.2913" → [lng, lat]. Accepts "lat, lng" (Google Maps order) or degrees-minutes-seconds: 33°30'47"N 36°17'29"E
export function parseCoordinates(text: string): [number, number] | null {
  const dms = [...text.matchAll(/(\d+(?:\.\d+)?)\s*°\s*(?:(\d+(?:\.\d+)?)\s*['′]\s*)?(?:(\d+(?:\.\d+)?)\s*["″]\s*)?([NSEW])/gi)]
  if (dms.length === 2) {
    const value = (m: RegExpMatchArray) => {
      const v = Number(m[1]) + Number(m[2] ?? 0) / 60 + Number(m[3] ?? 0) / 3600
      return /[SW]/i.test(m[4]) ? -v : v
    }
    const lat = dms.find((m) => /[NS]/i.test(m[4]))
    const lng = dms.find((m) => /[EW]/i.test(m[4]))
    if (lat && lng) return [value(lng), value(lat)]
  }
  const nums = text.match(/-?\d+(?:\.\d+)?/g)?.map(Number)
  if (nums?.length !== 2) return null
  const [lat, lng] = nums
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
  return [lng, lat]
}

// ---------- Export ----------

// KML colors are aabbggrr (alpha, blue, green, red)
function kmlColor(hex: string | undefined, opacity: number): string {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex ?? '')?.[1] ?? 'c8102e'
  const a = Math.round(Math.max(0, Math.min(1, opacity)) * 255).toString(16).padStart(2, '0')
  return `${a}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`
}

const esc = (s: unknown) => String(s ?? '').replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!)
const coords = (list: Position[]) => list.map((p) => `${p[0]},${p[1]}`).join(' ')

export function toKml(features: AnyFeature[], name: string): string {
  const placemarks = features.map((f) => {
    const p = f.properties ?? {}
    const g = f.geometry
    const ring = (r: Position[], i: number) => {
      const tag = i === 0 ? 'outerBoundaryIs' : 'innerBoundaryIs'
      return `<${tag}><LinearRing><coordinates>${coords(r)}</coordinates></LinearRing></${tag}>`
    }
    const geometry =
      g.type === 'Point'
        ? `<Point><coordinates>${coords([g.coordinates])}</coordinates></Point>`
        : g.type === 'LineString'
          ? `<LineString><tessellate>1</tessellate><coordinates>${coords(g.coordinates)}</coordinates></LineString>`
          : g.type === 'Polygon'
            ? `<Polygon>${g.coordinates.map(ring).join('')}</Polygon>`
            : ''
    if (!geometry) return ''
    const style = `<Style><LineStyle><color>${kmlColor(p.stroke ?? p.fill, 1)}</color><width>${p['stroke-width'] ?? 2}</width></LineStyle><PolyStyle><color>${kmlColor(p.fill ?? p.stroke, p['fill-opacity'] ?? 0.35)}</color></PolyStyle></Style>`
    return `<Placemark><name>${esc(p.name)}</name>${p.description ? `<description>${esc(p.description)}</description>` : ''}${style}${geometry}</Placemark>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(name)}</name>\n${placemarks.join('\n')}\n</Document></kml>\n`
}

export function toGeoJson(features: AnyFeature[]): string {
  const clean = features.map((f) => {
    const properties = { ...f.properties }
    delete properties.mode // the editor's own field
    return { type: 'Feature', geometry: f.geometry, properties }
  })
  return JSON.stringify({ type: 'FeatureCollection', features: clean }, null, 2)
}

// One row per shape: its name, type, center and size (Excel opens it; Arabic stays readable thanks to the BOM)
export function toCsv(features: AnyFeature[]): string {
  const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const rows = features.map((f) => {
    const m = measure(f)
    return [f.properties.name, m.kind, m.center[1].toFixed(6), m.center[0].toFixed(6), m.areaKm2?.toFixed(3) ?? '', (m.lengthKm ?? m.perimeterKm)?.toFixed(3) ?? '', f.properties.description]
      .map(cell)
      .join(',')
  })
  return '\uFEFF' + ['name,type,lat,lng,area_km2,length_km,description', ...rows].join('\n') + '\n'
}

export function download(text: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ---------- Import ----------

// A GeoJSON, KML or CSV file → features (Multi shapes are split later by the editor)
export async function readFile(file: File): Promise<AnyFeature[]> {
  const name = file.name.toLowerCase()
  const text = await file.text()
  if (name.endsWith('.kml')) {
    const { kml } = await import('@tmcw/togeojson')
    const doc = new DOMParser().parseFromString(text, 'text/xml')
    return kmlStyleToProps(kml(doc).features as AnyFeature[])
  }
  if (name.endsWith('.csv') || name.endsWith('.txt')) return readCsv(text)
  const data = JSON.parse(text) as FeatureCollection | Feature
  const list = data.type === 'FeatureCollection' ? data.features : data.type === 'Feature' ? [data] : []
  return list.filter((f) => f?.geometry) as AnyFeature[]
}

// togeojson gives KML styles as fill / stroke / fill-opacity already; keep only what the editor uses
function kmlStyleToProps(features: AnyFeature[]): AnyFeature[] {
  return features
    .filter((f) => f.geometry)
    .map((f) => {
      const p = f.properties ?? {}
      const props: Props = { name: p.name ?? '', description: typeof p.description === 'string' ? p.description : '' }
      if (p.fill) props.fill = p.fill
      if (p.stroke) props.stroke = p.stroke
      if (typeof p['fill-opacity'] === 'number') props['fill-opacity'] = p['fill-opacity']
      if (typeof p['stroke-width'] === 'number') props['stroke-width'] = p['stroke-width']
      if (f.geometry.type === 'Point') props.icon = 'text'
      return { ...f, properties: props }
    })
}

// CSV with lat / lng columns (lat, latitude, y / lng, lon, longitude, x) and an optional name column → points
function readCsv(text: string): AnyFeature[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim())
  if (lines.length < 2) throw new Error('The CSV file is empty')
  const sep = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ','
  const split = (l: string) => l.split(new RegExp(`${sep}(?=(?:[^"]*"[^"]*")*[^"]*$)`)).map((c) => c.trim().replace(/^"|"$/g, '').replace(/""/g, '"'))
  const head = split(lines[0]).map((h) => h.toLowerCase())
  const col = (names: string[]) => head.findIndex((h) => names.includes(h))
  const lat = col(['lat', 'latitude', 'y'])
  const lng = col(['lng', 'lon', 'long', 'longitude', 'x'])
  const nameCol = col(['name', 'title', 'label', 'الاسم'])
  if (lat < 0 || lng < 0) throw new Error('The CSV needs a "lat" and a "lng" column')
  return lines.slice(1).flatMap((l) => {
    const c = split(l)
    const y = Number(c[lat])
    const x = Number(c[lng])
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(y) > 90 || Math.abs(x) > 180) return []
    return [{ type: 'Feature', geometry: { type: 'Point', coordinates: [x, y] }, properties: { icon: 'text', name: nameCol >= 0 ? c[nameCol] : '' } } as AnyFeature]
  })
}

// A polygon around a drawn rectangle / circle, for "select by area"
export function asPolygon(f: AnyFeature): PolygonFeature | null {
  return isPolygon(f) ? turfPolygon(f.geometry.coordinates) as PolygonFeature : null
}

// Does a shape touch this area? (any corner inside, or the area's corner inside the shape)
export function touches(f: AnyFeature, area: PolygonFeature): boolean {
  const g = f.geometry
  const points: Position[] = g.type === 'Point' ? [g.coordinates] : g.type === 'LineString' ? g.coordinates : g.type === 'Polygon' ? g.coordinates[0] : []
  if (points.some((p) => booleanPointInPolygon(p, area))) return true
  return isPolygon(f) && area.geometry.coordinates[0].some((p) => booleanPointInPolygon(p, f))
}
