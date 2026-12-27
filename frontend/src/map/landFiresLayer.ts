// Fire hotspots on land, seen by satellite (NASA FIRMS): small dots, bright yellow-orange when new and dark red when a day
// or two old, a bit bigger for a stronger fire. Clicking one tells when and which satellite saw it.
import * as maplibregl from 'maplibre-gl'
import type { Feature } from 'geojson'
import { buildPopup } from './popup'
import { arePopupsEnabled } from './shapesLayer'
import { countryName } from './filters'

const SOURCE = 'land-fires'
export const LAND_FIRE_LAYERS = ['land-fires-glow', 'land-fires']

export function setupLandFireLayers(map: maplibregl.Map) {
  map.addSource(SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
  // Hours since the satellite saw it → color: new = yellow-orange, 1 day = orange-red, 2 days = dark red
  const color: maplibregl.ExpressionSpecification = ['interpolate', ['linear'], ['get', 'age'], 0, '#ffd23f', 6, '#ff8c1a', 24, '#e0341b', 48, '#8f1d12']
  // Fire power (MW) → size, grows with the zoom
  const size = (k: number): maplibregl.ExpressionSpecification => [
    'interpolate', ['linear'], ['zoom'],
    4, ['*', k, ['interpolate', ['linear'], ['coalesce', ['get', 'frp'], 0], 0, 2, 50, 3.5]],
    10, ['*', k, ['interpolate', ['linear'], ['coalesce', ['get', 'frp'], 0], 0, 4, 50, 7]],
  ]
  map.addLayer({
    id: 'land-fires-glow',
    type: 'circle',
    source: SOURCE,
    paint: { 'circle-color': color, 'circle-radius': size(2.6), 'circle-blur': 1, 'circle-opacity': ['interpolate', ['linear'], ['get', 'age'], 0, 0.55, 48, 0.15] },
  })
  map.addLayer({
    id: 'land-fires',
    type: 'circle',
    source: SOURCE,
    paint: { 'circle-color': color, 'circle-radius': size(1), 'circle-stroke-width': 0.6, 'circle-stroke-color': 'rgba(60, 10, 0, 0.6)' },
  })

  map.on('click', 'land-fires', (e) => {
    if (!arePopupsEnabled()) return
    const f = e.features?.[0]
    if (!f) return
    const p = f.properties as Record<string, unknown>
    const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates
    const at = new Date(String(p.at))
    const sat = String(p.sat).replace('VIIRS_', '').replace('_NRT', '').replace('NOAA', 'NOAA-').replace('SNPP', 'Suomi NPP')
    new maplibregl.Popup({ maxWidth: '280px', offset: 8 })
      .setLngLat([lng, lat])
      .setDOMContent(
        buildPopup('Fire hotspot', `On land · ${countryName(String(p.country))} · ${ago(at)}`, [
          `Seen: ${at.toLocaleString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} UTC`,
          p.frp !== null && p.frp !== undefined && p.frp !== 'null' ? `Fire power: ${Number(p.frp).toFixed(1)} MW` : null,
          `Satellite: ${sat} (VIIRS)${p.conf === 'h' ? ' · high confidence' : ''}`,
          `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
          'A hot spot can be a strike, a burning field or a forest fire: not checked by our team. Source: NASA FIRMS',
        ]),
      )
      .addTo(map)
  })
  map.on('mouseenter', 'land-fires', () => arePopupsEnabled() && (map.getCanvas().style.cursor = 'pointer'))
  map.on('mouseleave', 'land-fires', () => arePopupsEnabled() && (map.getCanvas().style.cursor = ''))
}

function ago(at: Date): string {
  const h = Math.max(0, Math.round((Date.now() - at.getTime()) / 3_600_000))
  if (h < 1) return 'less than an hour ago'
  if (h < 48) return `${h} hour${h === 1 ? '' : 's'} ago`
  return `${Math.round(h / 24)} days ago`
}

// Puts these fires on the map (their age in hours is worked out now, for the colors)
export function showLandFires(map: maplibregl.Map, fires: Feature[]) {
  const now = Date.now()
  const features = fires.map((f) => ({ ...f, properties: { ...f.properties, age: (now - new Date(String(f.properties?.at)).getTime()) / 3_600_000 } }))
  map.getSource<maplibregl.GeoJSONSource>(SOURCE)?.setData({ type: 'FeatureCollection', features })
}
