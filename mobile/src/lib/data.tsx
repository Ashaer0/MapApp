// The map's data, loaded once for the whole app and kept fresh, like the website:
// events every minute, siren alerts every 10 seconds, bases / frontlines / weapons when the app opens (and on pull-to-refresh).
// The Map and Events tabs share it, and the Events tab can ask the map to fly to an event.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { AppState } from 'react-native'
import { fetchAlerts, fetchEvents, fetchLayers, fetchLocations, fetchWeapons } from '../api/public'
import { ALERT_MINUTES } from '../map/ConflictMap'
import type { AlertsResponse, MapEvent, MapLayer, MapLocation, Weapon } from './types'

const EVENTS_REFRESH_MS = 60_000
const ALERTS_REFRESH_MS = 10_000

interface MapData {
  locations: MapLocation[]
  events: MapEvent[]
  layers: MapLayer[]
  weapons: Weapon[]
  alerts: AlertsResponse
  loaded: boolean
  failed: boolean
  reload: () => Promise<void>
  focus: { center: [number, number]; zoom: number; at: number } | null // "show on map" from another tab
  showOnMap: (center: [number, number], zoom?: number) => void
}

const DataContext = createContext<MapData | null>(null)

export function DataProvider({ children }: { children: ReactNode }) {
  const [locations, setLocations] = useState<MapLocation[]>([])
  const [events, setEvents] = useState<MapEvent[]>([])
  const [layers, setLayers] = useState<MapLayer[]>([])
  const [weapons, setWeapons] = useState<Weapon[]>([])
  const [alerts, setAlerts] = useState<AlertsResponse>({ alerts: [], areas: [] })
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  const [focus, setFocus] = useState<MapData['focus']>(null)
  const active = useRef(AppState.currentState === 'active')

  const loadEvents = useCallback(async () => {
    try {
      setEvents(await fetchEvents())
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])

  const loadAlerts = useCallback(async () => {
    try {
      setAlerts(await fetchAlerts(ALERT_MINUTES))
    } catch {
      // the next try is in 10 seconds
    }
  }, [])

  const reload = useCallback(async () => {
    await Promise.all([
      fetchLocations().then(setLocations).catch(() => setFailed(true)),
      fetchLayers().then(setLayers).catch(() => setFailed(true)),
      fetchWeapons().then(setWeapons).catch(() => {}),
      loadEvents(),
      loadAlerts(),
    ])
    setLoaded(true)
  }, [loadEvents, loadAlerts])

  useEffect(() => {
    reload()
    // Only while the app is on screen: no requests (and no battery) in the background
    const events = setInterval(() => active.current && loadEvents(), EVENTS_REFRESH_MS)
    const alerts = setInterval(() => active.current && loadAlerts(), ALERTS_REFRESH_MS)
    const sub = AppState.addEventListener('change', (state) => {
      const wasActive = active.current
      active.current = state === 'active'
      if (!wasActive && active.current) {
        loadEvents()
        loadAlerts()
      }
    })
    return () => {
      clearInterval(events)
      clearInterval(alerts)
      sub.remove()
    }
  }, [reload, loadEvents, loadAlerts])

  const showOnMap = useCallback((center: [number, number], zoom = 9) => setFocus({ center, zoom, at: Date.now() }), [])

  return (
    <DataContext.Provider value={{ locations, events, layers, weapons, alerts, loaded, failed, reload, focus, showOnMap }}>
      {children}
    </DataContext.Provider>
  )
}

export function useMapData() {
  const data = useContext(DataContext)
  if (!data) throw new Error('useMapData must be used inside <DataProvider>')
  return data
}
