// place.ts: Helpers for the admin's event form: which country a point is in, reading a place someone pasted
// (coordinates, a Google Maps link or a town name), and distances between events.
import booleanPointInPolygon from '@turf/boolean-point-in-polygon'
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson'
import { MAPTILER_KEY } from '../../map/config'

type Border = Feature<Polygon | MultiPolygon, { code: string }>

// Natural Earth borders in /public/borders.json (233 countries), loaded once when first needed
let borders: Promise<Border[]> | null = null
function loadBorders(): Promise<Border[]> {
  borders ??= fetch('/borders.json')
    .then((res) => {
      if (!res.ok) throw new Error('borders.json')
      return res.json() as Promise<FeatureCollection<Polygon | MultiPolygon, { code: string }>>
    })
    .then((fc) => fc.features)
    .catch((err) => {
      borders = null // try again next time
      throw err
    })
  return borders
}

// The 2-letter code of the country the point is in, or null (at sea, or the borders could not load)
export async function countryAt(lat: number, lng: number): Promise<string | null> {
  try {
    const list = await loadBorders()
    const hit = list.find((f) => booleanPointInPolygon([lng, lat], f))
    return hit?.properties.code ?? null
  } catch {
    return null
  }
}

export interface Point {
  lat: number
  lng: number
}

const valid = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180

// Reads coordinates from what someone typed or pasted. Accepts:
//   "48.2841, 37.1752"  "48.2841 37.1752"
//   Google Maps links: ".../@48.28,37.17,12z", "...?q=48.28,37.17", "...!3d48.28!4d37.17"
// Returns null for anything else (then it may be a town name: see findPlace).
export function readCoordinates(text: string): Point | null {
  const s = text.trim()
  if (!s) return null
  const patterns = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/, // the exact pin in a Google Maps link
    /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/, // the map's centre in a Google Maps link
    /[?&](?:q|query|ll|center)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i,
    /^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/, // plain "lat, lng"
  ]
  for (const re of patterns) {
    const m = s.match(re)
    if (m) {
      const lat = Number(m[1])
      const lng = Number(m[2])
      if (valid(lat, lng)) return { lat, lng }
    }
  }
  return null
}

export interface FoundPlace extends Point {
  name: string // "Kharkiv, Ukraine"
}

// Looks up a town or place by name (MapTiler, the same service as the map's tiles). [] if nothing or no key.
export async function findPlace(name: string, signal?: AbortSignal): Promise<FoundPlace[]> {
  if (!MAPTILER_KEY || name.trim().length < 2) return []
  const url = `https://api.maptiler.com/geocoding/${encodeURIComponent(name.trim())}.json?key=${MAPTILER_KEY}&limit=5&language=en`
  const res = await fetch(url, { signal })
  if (!res.ok) return []
  const data = (await res.json()) as { features?: { center: [number, number]; place_name?: string; text?: string }[] }
  return (data.features ?? []).map((f) => ({ lng: f.center[0], lat: f.center[1], name: f.place_name ?? f.text ?? '' }))
}

// Distance in km between two points (haversine)
export function kmBetween(a: Point, b: Point): number {
  const R = 6371
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLng = (b.lng - a.lng) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export const fmtCoord = (p: Point) => `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`

// "38 min ago", "5 h ago", "3 d ago", or a date for older ones
export function ago(iso: string, now = Date.now()): string {
  const min = Math.round((now - new Date(iso).getTime()) / 60000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  const h = Math.round(min / 60)
  if (h < 48) return `${h} h ago`
  const d = Math.round(h / 24)
  if (d < 14) return `${d} d ago`
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
