// History stories on the map: the story's country gets a dashed gold border, and a gold label
// (date + title) sits on it. Clicking the label opens the story in the side panel.
// Gold is only used for history, so it never looks like the live (red) events.
import * as maplibregl from 'maplibre-gl'
import type { Feature, FeatureCollection } from 'geojson'
import type { HistoryEvent, HistorySummary } from '../types'
import { loadBorders } from './reachLayer'

export const HISTORY_GOLD = '#a8730f'
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }

// ---------- Setup (once, after the map has loaded) ----------

export function setupHistoryLayers(map: maplibregl.Map) {
  map.addSource('history-countries', { type: 'geojson', data: EMPTY })
  // Under the frontlines, so the live map stays readable on top
  const below = map.getLayer('shapes-fill') ? 'shapes-fill' : undefined
  map.addLayer({ id: 'history-fill', type: 'fill', source: 'history-countries', paint: { 'fill-color': HISTORY_GOLD, 'fill-opacity': 0.05 } }, below)
  map.addLayer(
    {
      id: 'history-line',
      type: 'line',
      source: 'history-countries',
      paint: { 'line-color': HISTORY_GOLD, 'line-width': 2, 'line-dasharray': [3, 2] },
    },
    below,
  )
}

// "3 Jan 2026" from "2026-01-03T09:00" (the time is local to the event: no time zone to convert)
export function storyDay(time: string, lang: 'en' | 'ar' = 'en'): string {
  const [y, m, d] = time.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(lang === 'ar' ? 'ar-LB-u-nu-latn' : 'en-GB', {
    day: 'numeric',
    month: lang === 'ar' ? 'long' : 'short',
    year: 'numeric',
  })
}

// "09:00", with the day in front when the story lasts more than one day ("4 Jan, 02:00")
export function stepTime(story: HistoryEvent, time: string): string {
  const clock = time.slice(11, 16)
  if (story.starts_at.slice(0, 10) === story.ends_at.slice(0, 10)) return clock
  const [y, m, d] = time.slice(0, 10).split('-').map(Number)
  const day = new Date(y, m - 1, d).toLocaleDateString(story.language === 'ar' ? 'ar-LB-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short' })
  return `${day}, ${clock}`
}

// ---------- Drawing ----------

// Shows these stories: the borders of their countries and one label each.
// openId = the story open in the side panel (it gets no label). Returns a function that removes the labels.
export function showHistory(map: maplibregl.Map, stories: HistorySummary[], openId: number | null, onOpen: (id: number) => void): () => void {
  let cancelled = false
  const source = map.getSource('history-countries') as maplibregl.GeoJSONSource | undefined

  // The borders file is the same one "Weapon reach" uses: downloaded once, only if there's a story to show
  if (stories.length === 0) {
    source?.setData(EMPTY)
  } else {
    const codes = new Set(stories.map((s) => s.country_code))
    loadBorders()
      .then((all) => {
        if (cancelled) return
        const features = all.features.filter((f: Feature) => codes.has(f.properties?.code))
        source?.setData({ type: 'FeatureCollection', features })
      })
      .catch((err) => console.error('Could not load the country borders', err))
  }

  // The labels are HTML buttons placed on the map (easy to style, and they work with the keyboard).
  // The open story has no label: it's in the side panel, and its label would hide the movers.
  const markers = stories.filter((s) => s.id !== openId).map((s) => {
    const label = document.createElement('button')
    label.type = 'button'
    label.className = 'history-label'
    label.dir = s.language === 'ar' ? 'rtl' : 'ltr'
    label.innerHTML = `<span class="history-label-icon" aria-hidden="true"></span><span class="history-label-text"><small></small><b></b></span>`
    // textContent, not HTML: a title is text written by an admin, never markup
    label.querySelector('small')!.textContent = storyDay(s.starts_at, s.language)
    label.querySelector('b')!.textContent = s.title
    label.setAttribute('aria-label', `History: ${s.title}`)
    label.addEventListener('click', (e) => {
      e.stopPropagation() // the click is for the label, not for whatever is under it on the map
      onOpen(s.id)
    })
    return new maplibregl.Marker({ element: label, anchor: 'bottom' }).setLngLat([s.label_lng, s.label_lat]).addTo(map)
  })

  return () => {
    cancelled = true
    markers.forEach((m) => m.remove())
  }
}