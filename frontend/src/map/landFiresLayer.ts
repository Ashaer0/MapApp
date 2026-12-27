// Fire hotspots on land, seen by satellite (NASA FIRMS), the whole world, last 24 hours: the same glowing red dot
// as the ones at sea. Zoomed out, one dot stands for the hotspots around it (a bit bigger when there are many);
// zoomed in, each hotspot is its own dot. Clicking one tells what it is.
import * as maplibregl from 'maplibre-gl'
import type { Feature } from 'geojson'
import { fetchLandFires, type LandFires } from '../api/fires'
import { buildPopup } from './popup'
import { arePopupsEnabled } from './shapesLayer'
import { countryName } from './filters'

const SOURCE = 'land-fires'
export const LAND_FIRE_LAYERS = ['land-fires-glow', 'land-fires']

const FIRE = '#ff2a14' // the sea fires' dot (map.css .map-key-dot.fire)
const FIRE_EDGE = '#a30d00'
const WORLD_UP_TO_ZOOM = 3 // like the backend (config/landFires.ts): up to here one answer for the whole world
const MAX_GROUPED_ZOOM = 6 // from 7, each hotspot on its own

export function setupLandFireLayers(map: maplibregl.Map) {
  map.addSource(SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
  // Size: grows with the zoom, and a little with how many hotspots a dot stands for
  const many: maplibregl.ExpressionSpecification = ['interpolate', ['linear'], ['ln', ['get', 'n']], 0, 1, 5, 1.8]
  const size = (k: number): maplibregl.ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], 2, ['*', k * 1.6, many], 6, ['*', k * 2.6, many], 10, ['*', k * 4, many]]
  map.addLayer({
    id: 'land-fires-glow',
    type: 'circle',
    source: SOURCE,
    paint: { 'circle-color': FIRE, 'circle-radius': size(2.4), 'circle-blur': 1, 'circle-opacity': 0.35 },
  })
  map.addLayer({
    id: 'land-fires',
    type: 'circle',
    source: SOURCE,
    paint: { 'circle-color': FIRE, 'circle-radius': size(1), 'circle-stroke-width': 0.8, 'circle-stroke-color': FIRE_EDGE },
  })

  map.on('click', 'land-fires', (e) => {
    if (!arePopupsEnabled()) return
    const f = e.features?.[0]
    if (!f) return
    const p = f.properties as Record<string, unknown>
    const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates
    const at = new Date(String(p.at))
    const n = Number(p.n) || 1
    const where = countryName(String(p.country))
    const lines =
      n > 1
        ? [
            `${n} hotspots around here in the last 24 hours`,
            `Latest: ${when(at)}`,
            'Zoom in to see each one.',
            'Seen by satellite, not checked by our team. Source: NASA FIRMS',
          ]
        : [
            `Seen: ${when(at)}`,
            p.frp !== undefined ? `Fire power: ${Number(p.frp).toFixed(1)} MW` : null,
            p.sat ? `Satellite: ${satName(String(p.sat))} (VIIRS)${p.conf === 'h' ? ' · high confidence' : ''}` : null,
            `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
            'A hotspot can be a strike, a burning field or a forest fire: not checked by our team. Source: NASA FIRMS',
          ]
    new maplibregl.Popup({ maxWidth: '280px', offset: 8 })
      .setLngLat([lng, lat])
      .setDOMContent(buildPopup(n > 1 ? 'Fire hotspots' : 'Fire hotspot', `On land · ${where} · ${ago(at)}`, lines))
      .addTo(map)
  })
  map.on('mouseenter', 'land-fires', () => arePopupsEnabled() && (map.getCanvas().style.cursor = 'pointer'))
  map.on('mouseleave', 'land-fires', () => arePopupsEnabled() && (map.getCanvas().style.cursor = ''))
}

const satName = (s: string) => s.replace('VIIRS_', '').replace('_NRT', '').replace('NOAA', 'NOAA-').replace('SNPP', 'Suomi NPP')
const when = (at: Date) =>
  `${at.toLocaleString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} UTC`

function ago(at: Date): string {
  const h = Math.max(0, Math.round((Date.now() - at.getTime()) / 3_600_000))
  return h < 1 ? 'less than an hour ago' : `${h} hour${h === 1 ? '' : 's'} ago`
}

export function showLandFires(map: maplibregl.Map, fires: Feature[]) {
  map.getSource<maplibregl.GeoJSONSource>(SOURCE)?.setData({ type: 'FeatureCollection', features: fires })
}

// Loads the hotspots for what the map shows: the whole world when zoomed out, the view (in 10° squares) when closer.
// Again after each move (only when the request changes) and every 10 minutes. Returns a function that stops it.
export function followLandFires(map: maplibregl.Map, onData: (features: LandFires['features']) => void): () => void {
  let last = ''
  let asked = 0
  const load = (force = false) => {
    let zoom = Math.floor(map.getZoom())
    let box: [number, number, number, number] | undefined
    if (zoom > WORLD_UP_TO_ZOOM) {
      const b = map.getBounds()
      const snap = (v: number, up: boolean) => (up ? Math.ceil(v / 10) : Math.floor(v / 10)) * 10
      box = [Math.max(snap(b.getWest(), false), -180), Math.max(snap(b.getSouth(), false), -90), Math.min(snap(b.getEast(), true), 180), Math.min(snap(b.getNorth(), true), 90)]
      // Very wide view (big screen, or across the date line): ask for the whole world instead
      if (box[2] - box[0] > 120 || box[3] - box[1] > 90 || box[0] >= box[2]) {
        box = undefined
        zoom = WORLD_UP_TO_ZOOM
      }
    }
    zoom = Math.min(zoom, MAX_GROUPED_ZOOM + 1) // from 7 the answer is the same: each hotspot on its own
    const key = `${zoom}|${box?.join(',') ?? 'world'}`
    if (key === last && !force) return
    last = key
    const mine = ++asked
    fetchLandFires(zoom, box)
      .then((fc) => mine === asked && onData(fc.features)) // a slower, older answer is dropped
      .catch((err) => console.error('Could not load fire hotspots', err))
  }
  const onMove = () => load()
  map.on('moveend', onMove)
  load()
  const timer = setInterval(() => load(true), 10 * 60 * 1000)
  return () => {
    map.off('moveend', onMove)
    clearInterval(timer)
  }
}
