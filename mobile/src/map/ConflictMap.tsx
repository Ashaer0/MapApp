// The map: MapTiler's satellite style with the conflict layers on top, drawn by MapLibre Native.
// The same layers and colors as the website (frontend/src/map/*Layer.ts):
//   frontlines & areas → reach from the border → air defence coverage → placed weapon ranges → siren alerts → bases → events
// Taps: the screen decides what to do (show an info card, place a weapon, pick a spot). This file only draws.
import { forwardRef, useImperativeHandle, useMemo, useRef } from 'react'
import { StyleSheet, View } from 'react-native'
import {
  Camera,
  GeoJSONSource,
  Images,
  Layer,
  Map,
  type CameraRef,
  type GeoJSONSourceRef,
  type MapRef,
} from '@maplibre/maplibre-react-native'
import type { Feature, FeatureCollection } from 'geojson'
import type { AlertsResponse, MapEvent, MapLayer, MapLocation } from '../lib/types'
import { arrowheads, type Bounds } from '../lib/geo'
import { absoluteUrl } from '../api/client'
import { iconPath } from '../api/public'

export const MAPTILER_KEY = process.env.EXPO_PUBLIC_MAPTILER_KEY ?? ''
const MAP_STYLE = `https://api.maptiler.com/maps/hybrid/style.json?key=${MAPTILER_KEY}`
export const START_CENTER: [number, number] = [53, 30] // Iran / Gulf
export const START_ZOOM = 3.4

const SHAPE_COLOR = '#e5484d'
const EVENT_COLOR = '#E53935'
export const ALERT_COLORS = { rockets: '#ff2d2d', drone: '#ff8c00', other: '#ffd400' }
export const ALERT_MINUTES = 5
const FONT = ['Noto Sans Regular'] // MapTiler's own fonts

const LOCATION_ICONS = {
  'loc-airport': require('../../assets/map-icons/airport.png'),
  'loc-military_base': require('../../assets/map-icons/military_base.png'),
  'loc-naval_base': require('../../assets/map-icons/naval_base.png'),
  'loc-air_defence': require('../../assets/map-icons/air_defence.png'),
  'loc-radar': require('../../assets/map-icons/radar.png'),
  'loc-missile_base': require('../../assets/map-icons/missile_base.png'),
  fighting: require('../../assets/map-icons/fighting.png'),
  explosion: require('../../assets/map-icons/explosion.png'),
  arrowhead: { source: require('../../assets/map-icons/arrowhead.png'), sdf: true },
}
const KNOWN_TYPES = ['airport', 'military_base', 'naval_base', 'air_defence', 'radar', 'missile_base']

// What was tapped, for the info card
export type MapHit =
  | { kind: 'location'; id: number; properties: Record<string, any> }
  | { kind: 'event'; id: number }
  | { kind: 'weapon'; properties: Record<string, any> }
  | { kind: 'alert'; properties: Record<string, any> }
  | { kind: 'shape'; properties: Record<string, any> }

export interface ConflictMapProps {
  locations: MapLocation[]
  events: MapEvent[]
  layers: MapLayer[]
  alerts: AlertsResponse
  systemLabels?: Record<number, string> // air defence sites: "Iron Dome · 70 km"
  placed?: FeatureCollection
  coverage?: FeatureCollection
  reach?: FeatureCollection
  cluster?: boolean
  initialCenter?: [number, number]
  initialZoom?: number
  pickMode?: boolean // the next tap is a spot (placing a weapon, picking a location): no info cards
  onHit?: (hit: MapHit | null) => void
  onPress?: (lngLat: [number, number]) => void
}

export interface ConflictMapHandle {
  flyTo: (center: [number, number], zoom?: number) => void
  fitBounds: (bounds: Bounds, padding?: number) => void
}

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }

const ConflictMap = forwardRef<ConflictMapHandle, ConflictMapProps>(function ConflictMap(
  {
    locations,
    events,
    layers,
    alerts,
    systemLabels = {},
    placed = EMPTY,
    coverage = EMPTY,
    reach = EMPTY,
    cluster = false,
    initialCenter = START_CENTER,
    initialZoom = START_ZOOM,
    pickMode = false,
    onHit,
    onPress,
  },
  ref,
) {
  const mapRef = useRef<MapRef>(null)
  const cameraRef = useRef<CameraRef>(null)
  const locationsRef = useRef<GeoJSONSourceRef>(null)
  const eventsRef = useRef<GeoJSONSourceRef>(null)

  useImperativeHandle(ref, () => ({
    flyTo: (center, zoom) => cameraRef.current?.flyTo({ center, zoom, duration: 900 }),
    fitBounds: (bounds, padding = 40) =>
      cameraRef.current?.fitBounds(bounds, { padding: { top: padding, bottom: padding, left: padding, right: padding }, duration: 800 }),
  }))

  // ---------- The data, as map features ----------

  const locationData = useMemo<FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: locations.map((l) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [l.lng, l.lat] },
        properties: {
          id: l.id,
          name: l.name,
          image: l.icon_id ? `file-icon-${l.icon_id}` : `loc-${KNOWN_TYPES.includes(l.type_code) ? l.type_code : 'military_base'}`,
          type_name: l.type_name,
          country_code: l.country_code,
          description: l.description ?? '',
          system: l.weapon_id ? (systemLabels[l.weapon_id] ?? '') : '',
          weapon_id: l.weapon_id ?? 0,
        },
      })),
    }),
    [locations, systemLabels],
  )

  const eventData = useMemo<FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: events.map((e) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [e.lng, e.lat] },
        properties: { id: e.id, color: e.color ?? EVENT_COLOR, fire: e.icon === 'fire' },
      })),
    }),
    [events],
  )

  const shapeData = useMemo<FeatureCollection>(() => {
    const features: Feature[] = layers.flatMap((layer) =>
      layer.geojson.features.map((f) => ({ ...f, properties: { ...f.properties, layer_name: layer.name, layer_date: layer.snapshot_date } })),
    )
    return { type: 'FeatureCollection', features: [...features, ...arrowheads(features, SHAPE_COLOR)] }
  }, [layers])

  const alertData = useMemo<FeatureCollection>(() => {
    const areas = new globalThis.Map(alerts.areas.map((a) => [a.id, a]))
    const done = new Set<number>()
    const features: Feature[] = []
    for (const alert of alerts.alerts) {
      const ageMin = (Date.now() - new Date(alert.started_at).getTime()) / 60_000
      for (const id of alert.area_ids) {
        const area = areas.get(id)
        if (!area || done.has(id)) continue
        done.add(id)
        features.push({
          type: 'Feature',
          geometry: area.polygon ? { type: 'Polygon', coordinates: [area.polygon] } : { type: 'Point', coordinates: [area.lng, area.lat] },
          properties: {
            name: area.name_ar ?? area.name_en ?? area.name_he,
            name_en: area.name_en ?? '',
            type: alert.type,
            type_name: alert.type_name,
            started_at: alert.started_at,
            age_min: ageMin,
          },
        })
      }
    }
    return { type: 'FeatureCollection', features }
  }, [alerts])

  // Icons from KMZ files (a flag, a tank…): loaded from the backend, only the ones in use
  const images = useMemo(() => {
    const all: Record<string, any> = { ...LOCATION_ICONS }
    const ids = new Set<number>()
    for (const l of locations) if (l.icon_id) ids.add(l.icon_id)
    for (const layer of layers) for (const f of layer.geojson.features) if (f.properties?.icon === 'file' && f.properties.iconId) ids.add(f.properties.iconId)
    for (const id of ids) all[`file-icon-${id}`] = { uri: absoluteUrl(iconPath(id)) }
    return all
  }, [locations, layers])

  // ---------- Taps ----------
  // The top-most thing under the finger wins: events, bases, placed weapons, alerts, then frontline shapes.

  async function handlePress(e: { nativeEvent: { lngLat: [number, number]; point: [number, number] } }) {
    const { lngLat, point } = e.nativeEvent
    if (pickMode) {
      onPress?.(lngLat)
      return
    }
    const map = mapRef.current
    if (!map) return
    const [x, y] = point
    const box: [[number, number], [number, number]] = [
      [x - 10, y - 10],
      [x + 10, y + 10],
    ]
    const query = (layers: string[]) => map.queryRenderedFeatures(box, { layers }).catch(() => [] as Feature[])

    // A group of events / bases: zoom in until it splits
    for (const [layer, source] of [
      ['events-clusters', eventsRef],
      ['locations-clusters', locationsRef],
    ] as const) {
      const [c] = await query([layer])
      if (c?.properties?.cluster_id !== undefined) {
        const zoom = await source.current?.getClusterExpansionZoom(c.properties.cluster_id).catch(() => null)
        if (zoom != null && c.geometry.type === 'Point') cameraRef.current?.easeTo({ center: c.geometry.coordinates as [number, number], zoom, duration: 500 })
        return
      }
    }

    const [event] = await query(['events-pins', 'events-fires'])
    if (event) return onHit?.({ kind: 'event', id: event.properties?.id })
    const [base] = await query(['locations-icons'])
    if (base) return onHit?.({ kind: 'location', id: base.properties?.id, properties: base.properties ?? {} })
    const [weapon] = await query(['weapon-center'])
    if (weapon) return onHit?.({ kind: 'weapon', properties: weapon.properties ?? {} })
    const [alert] = await query(['alerts-fill', 'alerts-dots'])
    if (alert) return onHit?.({ kind: 'alert', properties: alert.properties ?? {} })
    const [shape] = await query(['shapes-fill', 'shapes-line', 'shapes-icons', 'shapes-labels'])
    if (shape) return onHit?.({ kind: 'shape', properties: shape.properties ?? {} })
    onHit?.(null)
    onPress?.(lngLat)
  }

  const textPaint = { 'text-color': '#ffffff', 'text-halo-color': 'rgba(0, 0, 0, 0.8)', 'text-halo-width': 1.5 }
  const kind = (k: string) => ['==', ['get', 'kind'], k] as any
  const alertColor = ['match', ['get', 'type'], 'rockets', ALERT_COLORS.rockets, 'drone', ALERT_COLORS.drone, ALERT_COLORS.other] as any
  const shapeWidth = ['coalesce', ['get', 'stroke-width'], ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], 1.5, 3]]

  return (
    <View style={StyleSheet.absoluteFill}>
      <Map
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        mapStyle={MAP_STYLE}
        onPress={handlePress as any}
        compass
        compassPosition={{ top: 8, right: 8 }}
        attributionPosition={{ bottom: 8, left: 8 }}
        logo={false}
        touchPitch={false}
      >
        <Camera ref={cameraRef} initialViewState={{ center: initialCenter, zoom: initialZoom }} />
        <Images images={images} />

        {/* 1. Frontlines and areas */}
        <GeoJSONSource id="shapes" data={shapeData}>
          <Layer
            id="shapes-fill"
            type="fill"
            filter={['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false]}
            paint={{ 'fill-color': ['coalesce', ['get', 'fill'], SHAPE_COLOR], 'fill-opacity': ['coalesce', ['get', 'fill-opacity'], 0.35] }}
          />
          <Layer
            id="shapes-line"
            type="line"
            filter={['match', ['geometry-type'], ['LineString', 'MultiLineString', 'Polygon', 'MultiPolygon'], true, false]}
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{
              'line-color': ['coalesce', ['get', 'stroke'], ['get', 'fill'], SHAPE_COLOR],
              'line-opacity': ['coalesce', ['get', 'stroke-opacity'], 1],
              'line-width': ['interpolate', ['linear'], ['zoom'], 4, ['*', shapeWidth, 0.4], 10, shapeWidth] as any,
            }}
          />
          <Layer
            id="shapes-arrowheads"
            type="symbol"
            filter={['==', ['get', 'arrowhead'], true]}
            layout={{
              'icon-image': 'arrowhead',
              'icon-anchor': 'top',
              'icon-rotate': ['get', 'bearing'],
              'icon-rotation-alignment': 'map',
              'icon-size': ['interpolate', ['linear'], ['zoom'], 3, 0.1, 6, 0.22, 10, 0.45],
              'icon-allow-overlap': true,
              'icon-ignore-placement': true,
            }}
            paint={{ 'icon-color': ['get', 'color'] }}
          />
          <Layer
            id="shapes-icons"
            type="symbol"
            filter={['match', ['get', 'icon'], ['fighting', 'explosion', 'file'], true, false]}
            layout={{
              'icon-image': ['case', ['==', ['get', 'icon'], 'file'], ['concat', 'file-icon-', ['to-string', ['get', 'iconId']]], ['get', 'icon']],
              'icon-size': ['interpolate', ['linear'], ['zoom'], 3, 0.15, 5, 0.22, 7, 0.32, 10, 0.5],
              'icon-allow-overlap': true,
            }}
          />
          <Layer
            id="shapes-line-labels"
            type="symbol"
            minzoom={7}
            filter={['all', ['!=', ['get', 'name'], null], ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false]]}
            layout={{ 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 12, 'symbol-placement': 'line' }}
            paint={textPaint}
          />
          <Layer
            id="shapes-labels"
            type="symbol"
            minzoom={6}
            filter={['all', ['!=', ['get', 'name'], null], ['match', ['geometry-type'], ['LineString', 'MultiLineString'], false, true]]}
            layout={{
              'text-field': ['get', 'name'],
              'text-font': FONT,
              'text-size': ['case', ['==', ['get', 'icon'], 'text'], 15, 12],
              'text-offset': ['case', ['==', ['get', 'icon'], 'text'], ['literal', [0, 0]], ['literal', [0, 1.6]]],
              'text-max-width': 12,
            }}
            paint={textPaint}
          />
        </GeoJSONSource>

        {/* 2. Reach from the border: the country and one ring per range */}
        <GeoJSONSource id="reach" data={reach}>
          <Layer id="reach-fill" type="fill" filter={kind('ring')} paint={{ 'fill-color': ['get', 'color'], 'fill-opacity': 0.05 }} />
          <Layer id="reach-line" type="line" filter={kind('ring')} paint={{ 'line-color': ['get', 'color'], 'line-width': 2, 'line-opacity': 0.9 }} />
          <Layer id="reach-country" type="fill" filter={kind('country')} paint={{ 'fill-color': '#ffd666', 'fill-opacity': 0.22 }} />
          <Layer id="reach-country-line" type="line" filter={kind('country')} paint={{ 'line-color': '#ffffff', 'line-width': 2 }} />
          <Layer
            id="reach-labels"
            type="symbol"
            filter={kind('label')}
            layout={{ 'text-field': ['get', 'label'], 'text-font': FONT, 'text-size': 12 }}
            paint={{ 'text-color': ['get', 'color'], 'text-halo-color': 'rgba(14, 18, 23, 0.95)', 'text-halo-width': 3 }}
          />
        </GeoJSONSource>

        {/* 3. Air defence coverage: solid edge for interceptors, dashed for radars */}
        <GeoJSONSource id="defence" data={coverage}>
          <Layer id="defence-fill" type="fill" paint={{ 'fill-color': ['get', 'color'], 'fill-opacity': ['get', 'fill'] }} />
          <Layer
            id="defence-edge"
            type="line"
            filter={['==', ['get', 'dashed'], false]}
            paint={{ 'line-color': ['get', 'color'], 'line-width': 2 }}
          />
          <Layer
            id="defence-edge-dashed"
            type="line"
            filter={['==', ['get', 'dashed'], true]}
            paint={{ 'line-color': ['get', 'color'], 'line-width': 2, 'line-dasharray': [3, 2] }}
          />
          <Layer
            id="defence-label"
            type="symbol"
            layout={{ 'symbol-placement': 'line', 'symbol-spacing': 400, 'text-field': ['get', 'label'], 'text-font': FONT, 'text-size': 11 }}
            paint={{ 'text-color': '#e6e9ee', 'text-halo-color': 'rgba(14, 18, 23, 0.9)', 'text-halo-width': 1.5 }}
          />
        </GeoJSONSource>

        {/* 4. Weapons placed by the visitor */}
        <GeoJSONSource id="weapons" data={placed}>
          <Layer id="weapon-fill" type="fill" filter={kind('area')} paint={{ 'fill-color': ['get', 'color'], 'fill-opacity': 0.08 }} />
          <Layer id="weapon-edge" type="line" filter={kind('area')} paint={{ 'line-color': ['get', 'color'], 'line-width': 2, 'line-opacity': 0.95 }} />
          <Layer
            id="weapon-center"
            type="circle"
            filter={kind('center')}
            paint={{ 'circle-radius': 6, 'circle-color': '#0e1217', 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 2.5 }}
          />
          <Layer
            id="weapon-name"
            type="symbol"
            filter={kind('center')}
            layout={{ 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 12, 'text-offset': [0, 1.2], 'text-anchor': 'top' }}
            paint={{ 'text-color': '#e6e9ee', 'text-halo-color': 'rgba(14, 18, 23, 0.9)', 'text-halo-width': 1.5 }}
          />
          <Layer
            id="weapon-km"
            type="symbol"
            filter={kind('km')}
            layout={{ 'text-field': ['get', 'label'], 'text-font': FONT, 'text-size': 11, 'text-anchor': 'bottom', 'text-allow-overlap': true }}
            paint={{ 'text-color': '#e6e9ee', 'text-halo-color': 'rgba(14, 18, 23, 0.9)', 'text-halo-width': 1.5 }}
          />
        </GeoJSONSource>

        {/* 5. Siren alerts: strong when new, fading over the minutes */}
        <GeoJSONSource id="alerts" data={alertData}>
          <Layer
            id="alerts-fill"
            type="fill"
            filter={['==', ['geometry-type'], 'Polygon']}
            paint={{ 'fill-color': alertColor, 'fill-opacity': ['interpolate', ['linear'], ['get', 'age_min'], 0, 0.6, ALERT_MINUTES, 0.15] }}
          />
          <Layer id="alerts-outline" type="line" filter={['==', ['geometry-type'], 'Polygon']} paint={{ 'line-color': alertColor, 'line-width': 1.5 }} />
          <Layer
            id="alerts-dots"
            type="circle"
            filter={['==', ['geometry-type'], 'Point']}
            paint={{
              'circle-color': alertColor,
              'circle-radius': 6,
              'circle-stroke-color': '#ffffff',
              'circle-stroke-width': 1,
              'circle-opacity': ['interpolate', ['linear'], ['get', 'age_min'], 0, 1, ALERT_MINUTES, 0.3],
            }}
          />
        </GeoJSONSource>

        {/* 6. Bases, airports, air defence… (a new key when grouping changes: the native source is made again) */}
        <GeoJSONSource key={`locations-${cluster}`} id="locations" ref={locationsRef} data={locationData} cluster={cluster} clusterRadius={45}>
          <Layer
            id="locations-clusters"
            type="circle"
            filter={['has', 'point_count']}
            paint={{
              'circle-color': 'rgba(14, 18, 23, 0.9)',
              'circle-stroke-color': '#e6e9ee',
              'circle-stroke-width': 1.5,
              'circle-radius': ['step', ['get', 'point_count'], 14, 10, 17, 50, 21, 200, 26],
            }}
          />
          <Layer
            id="locations-count"
            type="symbol"
            filter={['has', 'point_count']}
            layout={{ 'text-field': ['get', 'point_count_abbreviated'], 'text-font': FONT, 'text-size': 12, 'text-allow-overlap': true }}
            paint={{ 'text-color': '#ffffff' }}
          />
          <Layer
            id="locations-icons"
            type="symbol"
            filter={['!', ['has', 'point_count']]}
            layout={{
              'icon-image': ['get', 'image'],
              'icon-size': ['interpolate', ['linear'], ['zoom'], 3, 0.08, 5, 0.12, 7, 0.17, 9, 0.22, 12, 0.27],
              'icon-allow-overlap': true,
            }}
          />
        </GeoJSONSource>

        {/* 7. Events: a colored dot per event, fires at sea as a glowing red dot */}
        <GeoJSONSource key={`events-${cluster}`} id="events" ref={eventsRef} data={eventData} cluster={cluster} clusterRadius={45}>
          <Layer
            id="events-clusters"
            type="circle"
            filter={['has', 'point_count']}
            paint={{
              'circle-color': 'rgba(229, 57, 53, 0.9)',
              'circle-stroke-color': '#ffffff',
              'circle-stroke-width': 1.5,
              'circle-radius': ['step', ['get', 'point_count'], 14, 10, 17, 50, 21, 200, 26],
            }}
          />
          <Layer
            id="events-count"
            type="symbol"
            filter={['has', 'point_count']}
            layout={{ 'text-field': ['get', 'point_count_abbreviated'], 'text-font': FONT, 'text-size': 12, 'text-allow-overlap': true }}
            paint={{ 'text-color': '#ffffff' }}
          />
          <Layer
            id="events-fire-glow"
            type="circle"
            filter={['all', ['!', ['has', 'point_count']], ['==', ['get', 'fire'], true]]}
            paint={{ 'circle-color': '#ff2814', 'circle-opacity': 0.45, 'circle-blur': 1, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 7, 9, 14] }}
          />
          <Layer
            id="events-fires"
            type="circle"
            filter={['all', ['!', ['has', 'point_count']], ['==', ['get', 'fire'], true]]}
            paint={{ 'circle-color': '#ff2a14', 'circle-stroke-color': '#a30d00', 'circle-stroke-width': 1, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 2.5, 9, 5] }}
          />
          <Layer
            id="events-pins"
            type="circle"
            filter={['all', ['!', ['has', 'point_count']], ['!=', ['get', 'fire'], true]]}
            paint={{
              'circle-color': ['get', 'color'],
              'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 5, 9, 8],
              'circle-stroke-color': '#ffffff',
              'circle-stroke-width': 2,
            }}
          />
        </GeoJSONSource>
      </Map>
    </View>
  )
})

export default ConflictMap
