// LayerEditor.tsx: The admin's full-screen frontline editor (Frontlines → Edit on map, or + New layer).
// The map fills the screen, with the map editor's tools floating on it like Google My Maps, opened on one layer.
// The previous version can be shown under the drawing as a dashed outline, to see what moved.
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Feature } from 'geojson'
import { fetchLayerVersion } from '../../api/admin'
import { MAP_STYLE, MAPTILER_KEY } from '../../map/config'
import type { Side } from '../../types'

const MapEditor = lazy(() => import('../MapEditor'))

interface Props {
  name: string
  side: Side
  isNew: boolean
  current: Feature[] // where to open the map: the layer's shapes (none → its country's borders)
  previous: { id: number; date: string } | null // the version before the current one, to show under the drawing
  editingDate: string | null // the date of the version being edited (null = new layer)
  onClose: (saved: boolean) => void
}

const EMPTY = { type: 'FeatureCollection' as const, features: [] as Feature[] }

function boundsOf(features: Feature[]): maplibregl.LngLatBounds | null {
  const b = new maplibregl.LngLatBounds()
  const add = (c: unknown): void => {
    if (Array.isArray(c) && typeof c[0] === 'number') b.extend(c as [number, number])
    else if (Array.isArray(c)) c.forEach(add)
  }
  features.forEach((f) => f.geometry && 'coordinates' in f.geometry && add(f.geometry.coordinates))
  return b.isEmpty() ? null : b
}

const showDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export default function LayerEditor({ name, side, isNew, current, previous, editingDate, onClose }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<maplibregl.Map | null>(null)
  const [failed, setFailed] = useState(!MAPTILER_KEY)
  const [dirty, setDirty] = useState(false)
  const [showPrev, setShowPrev] = useState(true)
  const [prevNote, setPrevNote] = useState('')

  // The map, fitted to the layer (or to its country's side for a new one)
  useEffect(() => {
    if (!box.current || !MAPTILER_KEY) return
    let m: maplibregl.Map
    try {
      m = new maplibregl.Map({ container: box.current, style: MAP_STYLE, center: [35, 33], zoom: 4, attributionControl: { compact: true }, dragRotate: false })
    } catch {
      setFailed(true)
      return
    }
    const watch = new ResizeObserver(() => m.resize())
    watch.observe(box.current)
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right')
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right')
    const b = boundsOf(current)
    // Room for the floating layer panel (left) and toolbar (top)
    const wide = box.current.clientWidth > 900
    const pad = { top: 90, bottom: 60, left: wide ? 400 : 40, right: 60 }
    if (b) m.fitBounds(b, { padding: pad, duration: 0, maxZoom: 12 })
    else
      fetch('/borders.json')
        .then((r) => r.json())
        .then((all: { features: Feature[] }) => {
          const country = all.features.filter((f) => (f.properties as { code?: string } | null)?.code === side.country_code)
          const cb = boundsOf(country)
          if (cb) m.fitBounds(cb, { padding: pad, duration: 0 })
        })
        .catch(() => {}) // stays on the region
    m.on('load', () => {
      m.addSource('prev', { type: 'geojson', data: EMPTY })
      m.addLayer({ id: 'prev-fill', type: 'fill', source: 'prev', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#1d2329', 'fill-opacity': 0.06 } })
      m.addLayer({ id: 'prev-line', type: 'line', source: 'prev', paint: { 'line-color': '#1d2329', 'line-width': 1.5, 'line-dasharray': [3, 2], 'line-opacity': 0.8 } })
      setMap(m)
    })
    return () => {
      watch.disconnect()
      m.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The previous version, under the drawing
  const previousId = previous?.id
  useEffect(() => {
    if (!map || !previousId) return
    let gone = false
    fetchLayerVersion(previousId)
      .then((v) => {
        if (gone) return
        ;(map.getSource('prev') as maplibregl.GeoJSONSource | undefined)?.setData(v.geojson)
        setPrevNote(v.note ?? '')
      })
      .catch(() => {})
    return () => {
      gone = true
    }
  }, [map, previousId])

  useEffect(() => {
    if (!map?.getLayer('prev-line')) return
    for (const id of ['prev-fill', 'prev-line']) map.setLayoutProperty(id, 'visibility', showPrev ? 'visible' : 'none')
  }, [map, showPrev])

  // Closing the tab with unsaved changes asks first
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function back() {
    if (dirty && !window.confirm('Leave the editor? Your changes are not saved.')) return
    onClose(false)
  }

  // The layer panel's title (top left, like My Maps' map title) and its previous-version toggle
  const panelTop = (
    <div className="le-head">
      <button type="button" className="icon-btn" onClick={back} aria-label="Back to Frontlines" title="Back to Frontlines">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M15 6l-6 6 6 6" />
        </svg>
      </button>
      <div className="le-name">
        <strong dir="auto">{name}</strong>
        <small>{isNew ? 'New layer' : `Editing the ${editingDate ? showDate(editingDate) : ''} version`}</small>
      </div>
    </div>
  )
  const panelBottom = previous && (
    <label className="le-toggle" title={prevNote || undefined}>
      <input type="checkbox" checked={showPrev} onChange={(e) => setShowPrev(e.target.checked)} />
      <span className="le-dash" aria-hidden="true" /> Show the {showDate(previous.date)} version
    </label>
  )

  return (
    <div className="le" role="region" aria-label={`Editing ${name}`}>
      <div ref={box} style={{ position: 'absolute', inset: 0 }} />
      {failed && <div className="pick-map-off">The map can't load here{!MAPTILER_KEY ? ' (no map key in this build)' : ''}.</div>}
      {map ? (
        <Suspense fallback={<p className="le-loading">Loading the editor…</p>}>
          <MapEditor
            map={map}
            country={side.country_code}
            onEditingChange={() => {}}
            onSaved={async () => {}}
            bases={[]}
            events={[]}
            startLayer={{ name, side }}
            onDirty={setDirty}
            onDone={(saved) => onClose(saved)}
            panelTop={panelTop}
            panelBottom={panelBottom}
          />
        </Suspense>
      ) : (
        <div className="le-loading">
          {!failed && 'Loading the map…'}
          {failed && (
            <button type="button" className="btn btn-small" onClick={() => onClose(false)}>
              Back to Frontlines
            </button>
          )}
        </div>
      )}
    </div>
  )
}
