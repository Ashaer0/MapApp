import * as maplibregl from 'maplibre-gl'
import type { FeatureCollection, Position } from 'geojson'
import { MAPTILER_KEY, MAP_STYLE } from '../map/config'
import type { Basemap } from './api'

// Satellite with place names (like the live map), or a normal street map
export function styleFor(basemap: Basemap): string {
  return basemap === 'streets' ? `https://api.maptiler.com/maps/streets-v2/style.json?key=${MAPTILER_KEY}` : MAP_STYLE
}

// Zoom the map so every shape is in view (when the maker saved no view)
export function fitToShapes(map: maplibregl.Map, data: FeatureCollection, padding = 60) {
  const box = new maplibregl.LngLatBounds()
  const add = (p: Position) => box.extend([p[0], p[1]])
  for (const f of data.features) {
    const g = f.geometry
    if (g.type === 'Point') add(g.coordinates)
    else if (g.type === 'LineString') g.coordinates.forEach(add)
    else if (g.type === 'Polygon') g.coordinates[0].forEach(add)
    else if (g.type === 'MultiLineString') g.coordinates.flat().forEach(add)
    else if (g.type === 'MultiPolygon') g.coordinates.flat(2).forEach(add)
  }
  if (!box.isEmpty()) map.fitBounds(box, { padding, maxZoom: 12, duration: 0 })
}
