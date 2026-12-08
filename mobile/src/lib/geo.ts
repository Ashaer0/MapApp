// Distances and shapes on the Earth, for weapon ranges, air defence coverage and "reach from the border".
// The same maths as the website (frontend/src/map/weaponsLayer.ts, Defencelayer.ts, reachLayer.ts),
// without the drawing: the map screen draws the results.
import type { Feature, FeatureCollection, MultiPolygon, Polygon, Position } from 'geojson'
import type { Weapon } from './types'

const EARTH_RADIUS_KM = 6371

export type Area = Feature<Polygon | MultiPolygon>
export type Bounds = [west: number, south: number, east: number, north: number]

// The point `km` away from `center` in direction `bearing` (degrees clockwise from north), following the Earth's curve
export function destination([lng, lat]: [number, number], km: number, bearing: number): Position {
  const toRad = Math.PI / 180
  const d = km / EARTH_RADIUS_KM
  const b = bearing * toRad
  const lat1 = lat * toRad
  const lng1 = lng * toRad
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b))
  const lng2 = lng1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2))
  return [lng2 / toRad, lat2 / toRad]
}

// Points of a circle of `km` around `center` (the first point repeated at the end, as GeoJSON wants)
export function circle(center: [number, number], km: number, steps = 128): Position[] {
  const points: Position[] = []
  for (let i = 0; i <= steps; i++) points.push(destination(center, km, (i / steps) * 360))
  return points
}

// The box around a range ring, for zooming the map to it
export function rangeBounds(center: [number, number], km: number): Bounds {
  return [destination(center, km, 270)[0], destination(center, km, 180)[1], destination(center, km, 90)[0], destination(center, km, 0)[1]]
}

// The box around some areas
export function areaBounds(areas: Area[]): Bounds {
  let [west, south, east, north] = [180, 90, -180, -90]
  for (const a of areas) {
    const polygons = a.geometry.type === 'Polygon' ? [a.geometry.coordinates] : a.geometry.coordinates
    for (const polygon of polygons)
      for (const [lng, lat] of polygon[0]) {
        west = Math.min(west, lng)
        east = Math.max(east, lng)
        south = Math.min(south, lat)
        north = Math.max(north, lat)
      }
  }
  return [west, south, east, north]
}

// ---------- Weapons placed by the visitor ----------

export interface PlacedWeapon {
  id: number
  weapon: Weapon
  center: [number, number]
  color: string
}

export const DEFAULT_RANGE_COLOR = '#9fb3c8' // weapons with no side

// The rings, their fill, the launch point and the labels of the placed weapons
export function placedFeatures(placed: PlacedWeapon[], ownerOf: (w: Weapon) => string): FeatureCollection {
  const features: Feature[] = []
  for (const { id, weapon: w, center, color } of placed) {
    features.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [circle(center, w.range_km)] }, properties: { kind: 'area', color } })
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: destination(center, w.range_km, 0) },
      properties: { kind: 'km', color, label: `${w.range_km.toLocaleString()} km` },
    })
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: center },
      properties: { kind: 'center', placed_id: id, color, name: w.name, type_name: w.type_name, range_km: w.range_km, owner: ownerOf(w), source: w.source ?? '' },
    })
  }
  return { type: 'FeatureCollection', features }
}

// ---------- Air defence ----------

export const DEFENCE_TYPES = ['air_defence', 'radar']
const BLUES = ['#b9e3ff', '#6cc0f5', '#2d95e6', '#1f63d6', '#3341c9']
const RADAR_COLOR = '#b0bec5'

// Blue by range among the country's interceptors (light = short, dark = long). Radars grey.
export function defenceColor(w: Weapon, all: Weapon[]): string {
  if (w.type_code === 'radar') return RADAR_COLOR
  const ranges = [...new Set(all.filter((d) => d.type_code !== 'radar' && d.country_code === w.country_code).map((d) => d.range_km))].sort((a, b) => a - b)
  const rank = ranges.length > 1 ? ranges.indexOf(w.range_km) / (ranges.length - 1) : 0
  return BLUES[Math.round(rank * (BLUES.length - 1))]
}

// The range around every site, merged into one shape. null = no sites.
export async function computeCoverage(sites: [number, number][], km: number): Promise<Area | null> {
  if (sites.length === 0) return null
  const circles: FeatureCollection<Polygon> = {
    type: 'FeatureCollection',
    features: sites.map((center) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circle(center, km, 64)] } })),
  }
  if (circles.features.length === 1) return circles.features[0]
  const { default: union } = await import('@turf/union')
  return union(circles) as Area | null
}

// ---------- Reach from the border ----------

export interface Reach {
  country: Area
  rings: { km: number; area: Area; color: string }[] // nearest first
}

const NEAR_COLOR = [255, 214, 102]
const FAR_COLOR = [240, 90, 50]
function ringColor(t: number) {
  const [r, g, b] = NEAR_COLOR.map((near, i) => Math.round(near + (FAR_COLOR[i] - near) * t))
  return `rgb(${r}, ${g}, ${b})`
}

// Borders: Natural Earth 1:50m (public domain), the same file as the website, inside the app
let borders: FeatureCollection | null = null
const computed = new Map<string, Reach | null>()

// One ring per distance the country's weapons reach, measured from any point of its border. null = no border shape.
export async function computeReach(countryCode: string, kms: number[]): Promise<Reach | null> {
  const distinct = [...new Set(kms)].sort((a, b) => a - b)
  const key = `${countryCode}:${distinct.join(',')}`
  if (computed.has(key)) return computed.get(key)!

  borders ??= require('../../assets/data/borders.json') as FeatureCollection
  const country = borders.features.find((f) => f.properties?.code === countryCode) as Area | undefined
  let reach: Reach | null = null
  if (country) {
    const { default: buffer } = await import('@turf/buffer')
    reach = {
      country,
      rings: distinct.map((km, i) => ({
        km,
        area: buffer(country, km, { units: 'kilometers', steps: 16 }) as Area,
        color: ringColor(distinct.length === 1 ? 0 : i / (distinct.length - 1)),
      })),
    }
  }
  computed.set(key, reach)
  return reach
}

// The rings as map features, with a "1,300 km" label on the north side of each
export function reachFeatures(reach: Reach): FeatureCollection {
  const features: Feature[] = [{ ...reach.country, properties: { kind: 'country' } }]
  for (const { km, area, color } of reach.rings) {
    features.push({ ...area, properties: { kind: 'ring', km, color } })
    const outer = area.geometry.type === 'Polygon' ? area.geometry.coordinates[0] : area.geometry.coordinates.flatMap((p) => p[0])
    const north = outer.reduce((a, b) => (b[1] > a[1] ? b : a))
    features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: north }, properties: { kind: 'label', label: `${km.toLocaleString()} km`, color } })
  }
  return { type: 'FeatureCollection', features }
}

// ---------- Frontline arrowheads ----------

function endBearing(line: Position[]): number {
  const [lng1, lat1] = line[line.length - 2]
  const [lng2, lat2] = line[line.length - 1]
  const latFactor = Math.cos((lat2 * Math.PI) / 180)
  return (Math.atan2((lng2 - lng1) * latFactor, lat2 - lat1) * 180) / Math.PI
}

// For each line with arrow = true: one extra point at its end, turned in the line's direction
export function arrowheads(features: Feature[], defaultColor: string): Feature[] {
  const result: Feature[] = []
  for (const f of features) {
    if (!f.properties?.arrow) continue
    const lines = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : []
    for (const line of lines) {
      if (line.length < 2) continue
      result.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: line[line.length - 1] },
        properties: { arrowhead: true, bearing: endBearing(line), color: f.properties.stroke ?? defaultColor },
      })
    }
  }
  return result
}
