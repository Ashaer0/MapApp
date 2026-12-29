// Military units (ORBAT) on the map: an APP-6 symbol in the side's color, the short name under it when zoomed in,
// and a popup with the unit's details and the chain of command above it.
import * as maplibregl from 'maplibre-gl'
import type { Feature, FeatureCollection } from 'geojson'
import type { OrbatUnit } from '../types'
import { buildPopup } from './popup'
import { echelonLabel, sidc, symbolCanvas, unitTypeLabel } from './milsymbols'
import { arePopupsEnabled } from './shapesLayer'

const SOURCE = 'orbat'
export const ORBAT_LAYERS = ['orbat-units', 'orbat-labels']

let units: OrbatUnit[] = [] // the last list shown, for the popups (chain of command)

// The map picture of one symbol, added once per look (kind + size + frame + HQ + color)
function imageFor(map: maplibregl.Map, u: OrbatUnit): { id: string; offset: [number, number] } {
  const id = `orbat-${sidc(u)}-${u.side_color}`
  const { canvas, anchor } = symbolCanvas(u, u.side_color)
  if (!map.hasImage(id)) {
    const ctx = canvas.getContext('2d')!
    map.addImage(id, ctx.getImageData(0, 0, canvas.width, canvas.height), { pixelRatio: 2 })
  }
  // The picture is placed by its top-left corner, moved so the frame's center sits on the unit's spot
  return { id, offset: [-anchor.x, -anchor.y] }
}

export function setupOrbatLayers(map: maplibregl.Map) {
  map.addSource(SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })

  map.addLayer({
    id: 'orbat-units',
    type: 'symbol',
    source: SOURCE,
    layout: {
      'icon-image': ['get', 'image'],
      'icon-anchor': 'top-left',
      'icon-offset': ['get', 'offset'],
      // Smaller when zoomed out, so a front full of units stays readable
      'icon-size': ['interpolate', ['linear'], ['zoom'], 4, 0.55, 7, 0.8, 10, 1],
      'icon-allow-overlap': true,
      // Big units on top of small ones
      'symbol-sort-key': ['get', 'rank'],
    },
  })

  map.addLayer({
    id: 'orbat-labels',
    type: 'symbol',
    source: SOURCE,
    minzoom: 7,
    layout: {
      'text-field': ['get', 'label'],
      'text-font': ['Noto Sans Regular'],
      'text-size': 11,
      'text-anchor': 'top',
      'text-offset': [0, 1.4],
      'text-max-width': 10,
    },
    paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(0, 0, 0, 0.85)', 'text-halo-width': 1.5 },
  })

  map.on('click', 'orbat-units', (e) => {
    if (!arePopupsEnabled()) return
    const id = e.features?.[0]?.properties?.id
    const unit = units.find((u) => u.id === id)
    if (unit) openUnitPopup(map, unit)
  })
  map.on('mouseenter', 'orbat-units', () => arePopupsEnabled() && (map.getCanvas().style.cursor = 'pointer'))
  map.on('mouseleave', 'orbat-units', () => arePopupsEnabled() && (map.getCanvas().style.cursor = ''))
}

// The units above this one, nearest first: "3rd Brigade › 1st Division › Northern Army"
export function chainOf(unit: OrbatUnit, all: OrbatUnit[]): OrbatUnit[] {
  const chain: OrbatUnit[] = []
  let parent = all.find((u) => u.id === unit.parent_id)
  while (parent && chain.length < 20 && !chain.includes(parent)) {
    chain.push(parent)
    parent = all.find((u) => u.id === parent!.parent_id)
  }
  return chain
}

export function openUnitPopup(map: maplibregl.Map, unit: OrbatUnit, all: OrbatUnit[] = units) {
  if (unit.lng === null || unit.lat === null) return
  const chain = chainOf(unit, all)
  const kind = [echelonLabel(unit.echelon), unitTypeLabel(unit.unit_type)].filter((x) => x && x !== 'No size').join(' · ')
  const sub = all.filter((u) => u.parent_id === unit.id).length
  new maplibregl.Popup({ maxWidth: '300px' })
    .setLngLat([unit.lng, unit.lat])
    .setDOMContent(
      buildPopup(unit.name, `${unit.side_name} · ${kind}${unit.headquarters ? ' · HQ' : ''}`, [
        chain.length > 0 ? `Part of: ${chain.map((u) => u.short_name || u.name).join(' › ')}` : null,
        sub > 0 ? `Units under it: ${sub}` : null,
        unit.commander ? `Commander: ${unit.commander}` : null,
        unit.strength ? `Strength: ${unit.strength}` : null,
        unit.equipment ? `Equipment: ${unit.equipment}` : null,
        unit.description,
        unit.source ? `Source: ${unit.source}` : null,
      ]),
    )
    .addTo(map)
}

const RANK: Record<string, number> = { none: 0, team: 1, squad: 2, section: 3, platoon: 4, company: 5, battalion: 6, regiment: 7, brigade: 8, division: 9, corps: 10, army: 11, army_group: 12 }

// Puts these units on the map (only the ones with a place)
export function showUnits(map: maplibregl.Map, list: OrbatUnit[], all: OrbatUnit[] = list) {
  units = all
  const features: Feature[] = list
    .filter((u) => u.lng !== null && u.lat !== null)
    .map((u) => {
      const { id, offset } = imageFor(map, u)
      return {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [u.lng!, u.lat!] },
        properties: { id: u.id, image: id, offset, label: u.short_name || u.name, rank: RANK[u.echelon] ?? 0 },
      }
    })
  const data: FeatureCollection = { type: 'FeatureCollection', features }
  map.getSource<maplibregl.GeoJSONSource>(SOURCE)?.setData(data)
}
