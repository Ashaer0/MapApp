// The history "player": draws a story's movers on the map at any moment of its timeline.
// draw(t) puts every plane, ship… where it is at time t (minutes from the story's start) and draws the part
// of its route already travelled. The timeline bar calls draw() about 60 times a second while playing.
// This file is only downloaded when a visitor opens a story (MapPage imports it lazily).
import * as maplibregl from 'maplibre-gl'
import { along } from '@turf/along'
import { bearing } from '@turf/bearing'
import { greatCircle } from '@turf/great-circle'
import { length } from '@turf/length'
import { lineSliceAlong } from '@turf/line-slice-along'
import type { Feature, FeatureCollection, LineString } from 'geojson'
import type { HistoryEvent, MoverKind } from '../types'

const GOLD = '#a8730f'

// Story times are text like "2026-01-03T09:00" (local time of the event). As minutes they're easy to compare and add.
// Date.UTC is only used as a calculator here: every time of a story uses the same clock, so nothing shifts.
export function toMinutes(time: string): number {
  const [date, clock] = time.split('T')
  const [y, m, d] = date.split('-').map(Number)
  const [h, min] = clock.split(':').map(Number)
  return Date.UTC(y, m - 1, d, h, min) / 60_000
}

// The icons, all pointing up (north): the marker is turned to face where it's going
const ICONS: Record<MoverKind, string> = {
  plane: '<path d="M12 1.5c.9 0 1.4 1 1.4 2.4V9l8.1 4.6v2.2l-8.1-2.4v5l2.6 2v1.7L12 21l-4 1.1v-1.7l2.6-2v-5l-8.1 2.4v-2.2L10.6 9V3.9c0-1.4.5-2.4 1.4-2.4z"/>',
  helicopter: '<ellipse cx="12" cy="10" rx="3.2" ry="4.6"/><path d="M11.2 14h1.6v7h2v1.6H9.2V21h2z"/><path d="M3 4.5l18 11M21 4.5l-18 11" stroke-width="1.8" fill="none" stroke="currentColor"/>',
  drone: '<path d="M12 3l1.2 6 8.3 2.2v1.6l-8.3-.8-.7 6.5 2.5 1.8v1.2L12 20.8l-3 .7v-1.2l2.5-1.8-.7-6.5-8.3.8v-1.6L10.8 9z"/>',
  missile: '<path d="M12 1.5l2 4v11l2.5 3v2H13.2L12 20l-1.2 1.5H7.5v-2l2.5-3v-11z"/>',
  ship: '<path d="M12 2c2.5 3 4 6.5 4 10.5V21l-4-1.6L8 21v-8.5C8 8.5 9.5 5 12 2z"/>',
  vehicle: '<path d="M8.5 3h7l1.5 3.5V21H7V6.5z"/>',
}

interface Track {
  line: Feature<LineString>
  km: number // its length
  departs: number // minutes from the story's start
  arrives: number
  marker: maplibregl.Marker
  element: HTMLElement
}

export interface Player {
  draw: (t: number) => void // t = minutes from the story's start
  destroy: () => void
}

export function createPlayer(map: maplibregl.Map, story: HistoryEvent): Player {
  const start = toMinutes(story.starts_at)

  const tracks: Track[] = story.movers.map((m) => {
    // The shortest path on the globe: a gentle curve on the map. Very short or odd routes fall back to a straight line.
    let line: Feature<LineString>
    const curve = greatCircle([m.from_lng, m.from_lat], [m.to_lng, m.to_lat], { npoints: 120 })
    if (curve.geometry.type === 'LineString') line = curve as Feature<LineString>
    else line = { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[m.from_lng, m.from_lat], [m.to_lng, m.to_lat]] } }

    const element = document.createElement('div')
    element.className = `history-mover kind-${m.kind}`
    element.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor" stroke="#fff" stroke-width=".8" aria-hidden="true">${ICONS[m.kind]}</svg>`
    element.title = [m.label, m.approximate ? 'approximate route' : ''].filter(Boolean).join(' · ') // textContent-safe: title is plain text

    const marker = new maplibregl.Marker({ element, rotationAlignment: 'map' }).setLngLat([m.from_lng, m.from_lat]).addTo(map)
    return { line, km: length(line), departs: toMinutes(m.departs_at) - start, arrives: toMinutes(m.arrives_at) - start, marker, element }
  })

  // The planned routes (faint, dashed) and the part already travelled (solid)
  const routes: FeatureCollection = { type: 'FeatureCollection', features: tracks.map((t) => t.line) }
  map.addSource('history-plan', { type: 'geojson', data: routes })
  map.addLayer({ id: 'history-plan', type: 'line', source: 'history-plan', paint: { 'line-color': GOLD, 'line-width': 1.3, 'line-opacity': 0.45, 'line-dasharray': [2, 3] } })
  map.addSource('history-trail', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
  map.addLayer({ id: 'history-trail', type: 'line', source: 'history-trail', layout: { 'line-cap': 'round' }, paint: { 'line-color': GOLD, 'line-width': 2.8 } })

  function draw(t: number) {
    const trails: Feature<LineString>[] = []
    for (const track of tracks) {
      // How far along: 0 = still at the start, 1 = arrived
      const p = Math.min(1, Math.max(0, (t - track.departs) / (track.arrives - track.departs)))
      const km = p * track.km
      const here = along(track.line, km).geometry.coordinates
      // Face the way it's going: the bearing from here to a point a little further (or from a little before, at the end)
      const ahead = along(track.line, Math.min(track.km, km + 5)).geometry.coordinates
      const behind = along(track.line, Math.max(0, km - 5)).geometry.coordinates
      track.marker.setLngLat(here as [number, number]).setRotation(p < 1 ? bearing(here, ahead) : bearing(behind, here))
      track.element.classList.toggle('waiting', t < track.departs) // not left yet: faded
      if (p > 0) trails.push(lineSliceAlong(track.line, 0, Math.max(km, 0.01)))
    }
    ;(map.getSource('history-trail') as maplibregl.GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: trails })
  }

  function destroy() {
    tracks.forEach((t) => t.marker.remove())
    for (const id of ['history-trail', 'history-plan']) {
      if (map.getLayer(id)) map.removeLayer(id)
      if (map.getSource(id)) map.removeSource(id)
    }
  }

  return { draw, destroy }
}