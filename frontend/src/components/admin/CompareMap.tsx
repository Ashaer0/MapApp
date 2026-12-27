// CompareMap.tsx: Two versions of a frontline layer on one small map: the older one as a dashed outline,
// the newer one filled, what it gained in a darker colour and what it lost in grey.
import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Feature, FeatureCollection } from 'geojson'
import { MAP_STYLE, MAPTILER_KEY } from '../../map/config'

interface Props {
  older: Feature[] | null
  newer: Feature[] | null
  gained: Feature | null
  lost: Feature | null
  color: string
  className?: string
}

const fc = (features: (Feature | null)[] | null): FeatureCollection => ({ type: 'FeatureCollection', features: (features ?? []).filter((f): f is Feature => f !== null) })

export default function CompareMap({ older, newer, gained, lost, color, className = 'pick-map' }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(!MAPTILER_KEY)

  useEffect(() => {
    if (!box.current || !MAPTILER_KEY) return
    let m: maplibregl.Map
    try {
      m = new maplibregl.Map({ container: box.current, style: MAP_STYLE, center: [35, 33], zoom: 3, attributionControl: { compact: true }, dragRotate: false })
    } catch {
      setFailed(true)
      return
    }
    map.current = m
    const watch = new ResizeObserver(() => m.resize())
    watch.observe(box.current)
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    m.on('load', () => {
      for (const id of ['newer', 'gained', 'lost', 'older']) m.addSource(id, { type: 'geojson', data: fc(null) })
      const areas: maplibregl.FilterSpecification = ['==', ['geometry-type'], 'Polygon']
      m.addLayer({ id: 'newer-fill', type: 'fill', source: 'newer', filter: areas, paint: { 'fill-color': color, 'fill-opacity': 0.25 } })
      m.addLayer({ id: 'newer-line', type: 'line', source: 'newer', paint: { 'line-color': color, 'line-width': 1.5 } })
      m.addLayer({ id: 'gained', type: 'fill', source: 'gained', paint: { 'fill-color': color, 'fill-opacity': 0.6 } })
      m.addLayer({ id: 'lost', type: 'fill', source: 'lost', paint: { 'fill-color': '#5b6670', 'fill-opacity': 0.45 } })
      m.addLayer({ id: 'older-line', type: 'line', source: 'older', paint: { 'line-color': '#1d2329', 'line-width': 1.5, 'line-dasharray': [3, 2] } })
      setReady(true)
    })
    return () => {
      watch.disconnect()
      m.remove()
      map.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    ;(m.getSource('newer') as maplibregl.GeoJSONSource).setData(fc(newer))
    ;(m.getSource('older') as maplibregl.GeoJSONSource).setData(fc(older))
    ;(m.getSource('gained') as maplibregl.GeoJSONSource).setData(fc([gained]))
    ;(m.getSource('lost') as maplibregl.GeoJSONSource).setData(fc([lost]))
    // Fit both versions in view
    const b = new maplibregl.LngLatBounds()
    const add = (c: unknown): void => {
      if (Array.isArray(c) && typeof c[0] === 'number') b.extend(c as [number, number])
      else if (Array.isArray(c)) c.forEach(add)
    }
    ;[...(newer ?? []), ...(older ?? [])].forEach((f) => f.geometry && 'coordinates' in f.geometry && add(f.geometry.coordinates))
    if (!b.isEmpty()) m.fitBounds(b, { padding: 24, duration: 0, maxZoom: 12 })
  }, [older, newer, gained, lost, ready])

  return (
    <div className={className}>
      <div ref={box} style={{ position: 'absolute', inset: 0 }} />
      {failed && <div className="pick-map-off">The map can't load here{!MAPTILER_KEY ? ' (no map key in this build)' : ''}.</div>}
    </div>
  )
}
