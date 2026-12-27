// PickMap.tsx: A small map for the admin. Shows one pin; click the map or drag the pin to move it
// (when onPick is given). Other events can be shown as small dots around it.
import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { MAP_STYLE, MAPTILER_KEY } from '../../map/config'
import type { Point } from './place'

export interface Dot extends Point {
  color: string
  title: string
}

interface Props {
  point: Point | null
  onPick?: (p: Point) => void // without it the pin can't be moved
  dots?: Dot[]
  zoom?: number
  pinColor?: string
  className?: string
  hint?: string
  radiusKm?: number // a circle around the pin (the review queue shows what "nearby" means)
}

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

// A circle of radiusKm around p, as a polygon (64 points)
function circle(p: Point, radiusKm: number): GeoJSON.Feature {
  const coords: [number, number][] = []
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * 2 * Math.PI
    const dLat = (radiusKm / 111.32) * Math.sin(a)
    const dLng = (radiusKm / (111.32 * Math.cos((p.lat * Math.PI) / 180))) * Math.cos(a)
    coords.push([p.lng + dLng, p.lat + dLat])
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [coords] } }
}

export default function PickMap({ point, onPick, dots = [], zoom = 9, pinColor = '#c8102e', className = 'pick-map', hint, radiusKm }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const pin = useRef<maplibregl.Marker | null>(null)
  const pick = useRef(onPick)
  useEffect(() => {
    pick.current = onPick
  })
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(!MAPTILER_KEY)

  // Make the map once
  useEffect(() => {
    if (!box.current || !MAPTILER_KEY) return
    let m: maplibregl.Map
    try {
      m = new maplibregl.Map({
        container: box.current,
        style: MAP_STYLE,
        center: point ? [point.lng, point.lat] : [35, 33],
        zoom: point ? zoom : 3,
        attributionControl: { compact: true },
        dragRotate: false,
        pitchWithRotate: false,
      })
    } catch {
      setFailed(true) // no WebGL
      return
    }
    map.current = m
    // The map follows its box when it changes size (a panel opening, the window resized)
    const watch = new ResizeObserver(() => m.resize())
    watch.observe(box.current)
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    m.on('error', (e) => {
      // A tile that fails is fine; a style that fails means no map at all
      if (!m.isStyleLoaded() && String(e.error?.message ?? '').includes('style')) setFailed(true)
    })
    m.on('load', () => {
      m.addSource('dots', { type: 'geojson', data: EMPTY })
      m.addSource('ring', { type: 'geojson', data: EMPTY })
      m.addLayer({ id: 'ring-fill', type: 'fill', source: 'ring', paint: { 'fill-color': '#c8102e', 'fill-opacity': 0.07 } })
      m.addLayer({ id: 'ring-line', type: 'line', source: 'ring', paint: { 'line-color': '#c8102e', 'line-width': 1.2, 'line-dasharray': [3, 2] } })
      m.addLayer({
        id: 'dots',
        type: 'circle',
        source: 'dots',
        paint: { 'circle-radius': 5, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 },
      })
      setReady(true)
    })
    m.on('click', (e) => {
      if (pick.current) pick.current({ lat: e.lngLat.lat, lng: e.lngLat.lng })
    })
    return () => {
      watch.disconnect()
      m.remove()
      map.current = null
      pin.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The pin follows `point`
  useEffect(() => {
    const m = map.current
    if (!m) return
    if (!point) {
      pin.current?.remove()
      pin.current = null
      return
    }
    if (!pin.current) {
      pin.current = new maplibregl.Marker({ color: pinColor, draggable: !!onPick })
        .setLngLat([point.lng, point.lat])
        .addTo(m)
      pin.current.on('dragend', () => {
        const ll = pin.current!.getLngLat()
        pick.current?.({ lat: ll.lat, lng: ll.lng })
      })
    } else {
      pin.current.setLngLat([point.lng, point.lat])
    }
    // Bring the pin into view (fly only if it left the visible area, so dragging doesn't jump)
    const visible = m.getBounds().contains([point.lng, point.lat])
    if (!visible || m.getZoom() < 5) m.jumpTo({ center: [point.lng, point.lat], zoom: Math.max(m.getZoom(), zoom) })
  }, [point?.lat, point?.lng, ready])

  // The dots and the ring
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    ;(m.getSource('dots') as maplibregl.GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: dots.map((d) => ({
        type: 'Feature',
        properties: { color: d.color, title: d.title },
        geometry: { type: 'Point', coordinates: [d.lng, d.lat] },
      })),
    })
    ;(m.getSource('ring') as maplibregl.GeoJSONSource).setData(
      point && radiusKm ? { type: 'FeatureCollection', features: [circle(point, radiusKm)] } : EMPTY,
    )
  }, [dots, ready, point?.lat, point?.lng, radiusKm])

  return (
    <div className={className}>
      <div ref={box} style={{ position: 'absolute', inset: 0 }} />
      {failed && (
        <div className="pick-map-off">
          The map can't load here{!MAPTILER_KEY ? ' (no map key in this build)' : ''}. Type or paste the coordinates below.
        </div>
      )}
      {!failed && hint && <div className="pick-map-hint">{hint}</div>}
    </div>
  )
}
