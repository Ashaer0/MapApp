import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import type { GeoJSONStoreFeatures, TerraDraw } from 'terra-draw'
import type { Feature } from 'geojson'
import { AREA_TOOL_MODES, cancelDrawing, createDraw, finishDrawing, fromDraw, toDrawFeatures } from '../map/drawTools'
import { TACTICAL_TYPES } from '../map/tactical'
import { ECHELONS } from '../map/milsymbols'
import { createMap, errorText, fetchMyMap, isLoggedOut, logout, mapLink, updateMap, type BasedOn, type Basemap, type MapInput, type SiteData, type SiteLayer, type Visibility } from './api'
import Credit from './Credit'
import { liveMapShapes, SITE_LAYER_LABELS } from './fromLiveMap'
import { fetchCountries } from '../api/countries'
import type { Country } from '../types/countries'
import { navigate, onLink } from './router'
import { ShareButtons } from './Social'
import { fitToShapes, styleFor } from './mapStyles'

maplibregl.setWorkerUrl(workerUrl)

type Tool = 'select' | 'area' | 'rect' | 'circle' | 'freehand' | 'line' | 'arrow' | 'text' | 'fighting' | 'explosion'

// The tools' icons (24×24, drawn with lines like the main page's icons)
const TOOL_ICONS: Record<Tool, string> = {
  select: 'M6 3l12 9-5.5 1.2L15 19l-2.4 1.1-2.6-5.9L6 18z',
  area: 'M12 3l8.5 6.2-3.2 10H6.7L3.5 9.2z',
  rect: 'M4 6h16v12H4z',
  circle: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z',
  freehand: 'M3 17c3-6 5-9 7-6s1 7 4 5 3-9 7-10',
  line: 'M4 19L20 5',
  arrow: 'M4 18L18 6M11 6h7v7',
  text: 'M5 6V4h14v2M12 4v16M9 20h6',
  fighting: 'M12 2l2.2 6.3L20 6l-3.1 5.5L22 14l-6.1.8L16 21l-4-4.6L8 21l.1-6.2L2 14l5.1-2.5L4 6l5.8 2.3z',
  explosion: 'M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.9 2.9M15.5 15.5l2.9 2.9M5.6 18.4l2.9-2.9M15.5 8.5l2.9-2.9',
}

function ToolIcon({ tool }: { tool: Tool }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={TOOL_ICONS[tool]} />
    </svg>
  )
}

type Tab = 'draw' | 'details' | 'share'

const TOOLS: { tool: Tool; label: string; icon: string; mode: string; hint: string }[] = [
  { tool: 'select', label: 'Select', icon: '↖', mode: 'select', hint: 'Click a shape to change it. Drag its white corners to reshape it.' },
  { tool: 'area', label: 'Area', icon: '⬠', mode: 'polygon', hint: 'Click to add corners. Double-click (or Enter) to finish. Esc cancels.' },
  { tool: 'rect', label: 'Box', icon: '▭', mode: 'rectangle', hint: 'Click one corner, then the opposite corner.' },
  { tool: 'circle', label: 'Circle', icon: '◯', mode: 'circle', hint: 'Click the center, move out, click again.' },
  { tool: 'freehand', label: 'Freehand', icon: '✎', mode: 'freehand', hint: 'Click, draw by moving the mouse, click again to finish.' },
  { tool: 'line', label: 'Line', icon: '╱', mode: 'linestring', hint: 'Click to add points. Double-click (or Enter) to finish.' },
  { tool: 'arrow', label: 'Arrow', icon: '➜', mode: 'linestring', hint: 'Like a line; the arrowhead goes at the last point.' },
  { tool: 'text', label: 'Label', icon: 'T', mode: 'point', hint: 'Click where the text goes, then type it in the panel.' },
  { tool: 'fighting', label: 'Fighting', icon: '✸', mode: 'point', hint: 'Click where the fighting is.' },
  { tool: 'explosion', label: 'Blast', icon: '✹', mode: 'point', hint: 'Click where the explosion was.' },
]

const COLORS = ['#e5484d', '#f76b15', '#ffc53d', '#30a46c', '#12a594', '#3e63dd', '#8e4ec6', '#d6409f', '#1c2024', '#ffffff']

function defaultProps(tool: Tool, color: string) {
  if (tool === 'area' || tool === 'rect' || tool === 'circle' || tool === 'freehand') return { fill: color, stroke: color, 'fill-opacity': 0.35, 'stroke-width': 1.5 }
  if (tool === 'line') return { stroke: color, 'stroke-width': 3, arrow: false }
  if (tool === 'arrow') return { stroke: color, 'stroke-width': 4, arrow: true }
  return { icon: tool }
}

const VISIBILITY: { value: Visibility; label: string; hint: string }[] = [
  { value: 'draft', label: 'Draft', hint: 'Only you can see it.' },
  { value: 'unlisted', label: 'Link only', hint: 'Anyone with the link can see it. Not in the gallery.' },
  { value: 'public', label: 'Public', hint: 'In the community gallery and on your profile.' },
]

// The map maker's editor: /community/studio/new or /community/studio/12
export default function EditorPage({ id: startId }: { id: number | null }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const drawRef = useRef<TerraDraw | null>(null)
  const toolRef = useRef<Tool>('select')
  const colorRef = useRef(COLORS[0])
  const keptRef = useRef<Feature[]>([]) // shapes the editor can't edit (e.g. areas with holes): saved unchanged

  const [mapId, setMapId] = useState<number | null>(startId)
  const [slug, setSlug] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(startId === null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [visibility, setVisibility] = useState<Visibility>('draft')
  const [savedVisibility, setSavedVisibility] = useState<Visibility>('draft')
  const [basemap, setBasemap] = useState<Basemap>('satellite')
  const [hiddenByAdmin, setHiddenByAdmin] = useState(false)
  const [tool, setTool] = useState<Tool>('select')
  const [color, setColor] = useState(COLORS[0])
  const [selected, setSelected] = useState<{ id: string | number; props: Record<string, any> } | null>(null) // eslint-disable-line @typescript-eslint/no-explicit-any
  const [drawing, setDrawing] = useState(false)
  const [history, setHistory] = useState({ undo: false, redo: false })
  const [changed, setChanged] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [panelOpen, setPanelOpen] = useState(true)
  const [tab, setTab] = useState<Tab>('draw')
  const [sheetUp, setSheetUp] = useState(false) // phones: the panel pulled up
  // Copies (اقتباس): the credit, and whether others may copy this map
  const [allowCopy, setAllowCopy] = useState(true)
  const [basedOn, setBasedOn] = useState<BasedOn | null>(null)
  const [siteData, setSiteData] = useState<SiteData | null>(null) // live map data credited on the saved map
  const [pendingSite, setPendingSite] = useState<{ countries: string[]; layers: SiteLayer[] } | null>(null) // added since the last save
  // The layers of the map (shapes grouped by their "layer"): each can be deleted at once
  const [layers, setLayers] = useState<{ name: string; count: number }[]>([])
  // "Add from the live map"
  const [countries, setCountries] = useState<Country[]>([])
  const [liveOpen, setLiveOpen] = useState(startId === null)
  const [liveCountry, setLiveCountry] = useState('UA')
  const [liveLayers, setLiveLayers] = useState<SiteLayer[]>(['frontlines', 'bases'])
  const [liveBusy, setLiveBusy] = useState(false)
  const [liveNote, setLiveNote] = useState('')

  useEffect(() => {
    fetchCountries()
      .then((list) => {
        setCountries(list)
        if (list.length && !list.some((c) => c.code === 'UA')) setLiveCountry(list[0].code)
      })
      .catch(() => {})
  }, [])

  // Warn before closing the tab with unsaved changes
  useEffect(() => {
    if (!changed) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [changed])

  // ---------- The drawing tool ----------

  function chooseTool(next: Tool) {
    toolRef.current = next
    setTool(next)
    setSelected(null)
    drawRef.current?.setMode(TOOLS.find((t) => t.tool === next)!.mode)
  }

  // Starts Terra Draw on the map with these shapes (again after the map style changed: it removes everything)
  function startDraw(map: maplibregl.Map, features: Feature[]) {
    const draw = createDraw(map)
    draw.start()
    const store = toDrawFeatures(features, () => draw.getFeatureId())
    const results = draw.addFeatures(store)
    keptRef.current = [...keptRef.current, ...fromDraw(store.filter((_, i) => !results[i].valid))]
    draw.clearUndoRedoHistory()

    draw.on('finish', (id, context) => {
      setChanged(true)
      if (context.action !== 'draw') return
      const mode = draw.getSnapshotFeature(id)?.properties.mode as string | undefined
      if (mode && AREA_TOOL_MODES.includes(mode)) {
        // Box / circle / freehand become a normal area
        const shape = draw.getSnapshotFeature(id)!
        draw.removeFeatures([id])
        const [area] = toDrawFeatures([{ type: 'Feature', geometry: shape.geometry, properties: {} } as Feature], () => draw.getFeatureId())
        if (!draw.addFeatures([area])[0].valid) return
        id = area.id!
      }
      draw.updateFeatureProperties(id, defaultProps(toolRef.current, colorRef.current))
      chooseTool('select')
      draw.selectFeature(id)
    })
    draw.on('select', (id) => {
      setSelected({ id, props: { ...draw.getSnapshotFeature(id)?.properties } })
      setTab('draw')
    })
    draw.on('deselect', () => setSelected(null))
    draw.on('change', () => setDrawing(draw.getModeState() === 'drawing'))
    draw.on('history', () => {
      refreshLayers()
      setHistory({ undo: draw.canUndo(), redo: draw.canRedo() })
      setChanged(true)
      setSelected((cur) => {
        const f = cur && draw.getSnapshotFeature(cur.id)
        return f ? { id: cur.id, props: { ...f.properties } } : null
      })
    })
    drawRef.current = draw
    chooseTool(toolRef.current === 'select' ? 'select' : toolRef.current)
    refreshLayers()
  }

  // ---------- Layers ----------

  function refreshLayers() {
    const counts = new Map<string, number>()
    for (const f of currentFeatures()) {
      const name = (f.properties?.layer as string | undefined) || 'Drawn by you'
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    setLayers([...counts].map(([name, count]) => ({ name, count })))
  }

  function deleteLayer(name: string) {
    const draw = drawRef.current
    if (!draw || !window.confirm(`Delete the layer "${name}" and its shapes from your map?`)) return
    const inLayer = (props: Record<string, unknown> | null | undefined) => ((props?.layer as string | undefined) || 'Drawn by you') === name
    if (selected) draw.deselectFeature(selected.id)
    const ids = (draw.getSnapshot() as GeoJSONStoreFeatures[]).filter((f) => ['polygon', 'linestring', 'point'].includes(f.properties.mode as string) && inLayer(f.properties)).map((f) => f.id!)
    if (ids.length) draw.removeFeatures(ids)
    keptRef.current = keptRef.current.filter((f) => !inLayer(f.properties))
    setSelected(null)
    setChanged(true)
    refreshLayers()
    // Live map data not saved yet and now all deleted: no credit for it (saved data stays credited)
    const kind: SiteLayer | null = name === 'Bases' ? 'bases' : name === 'Events' ? 'events' : name.startsWith('Frontlines: ') ? 'frontlines' : null
    if (kind && !currentFeatures().some((f) => ((f.properties?.layer as string | undefined) ?? '').startsWith(kind === 'frontlines' ? 'Frontlines: ' : name))) {
      setPendingSite((cur) => (cur ? (cur.layers.length > 1 ? { ...cur, layers: cur.layers.filter((l) => l !== kind) } : null) : cur))
    }
  }

  // ---------- Add from the live map ----------

  async function addFromLiveMap() {
    const map = mapRef.current
    const draw = drawRef.current
    if (!map || !draw || !liveLayers.length) return
    setLiveBusy(true)
    setLiveNote('')
    try {
      const shapes = await liveMapShapes(liveCountry, liveLayers)
      if (!shapes.length) {
        setLiveNote('The live map has nothing for this choice right now.')
        return
      }
      const store = toDrawFeatures(shapes, () => draw.getFeatureId())
      const results = draw.addFeatures(store)
      keptRef.current = [...keptRef.current, ...fromDraw(store.filter((_, i) => !results[i].valid))]
      fitToShapes(map, { type: 'FeatureCollection', features: shapes })
      setPendingSite((cur) => ({
        countries: [...new Set([...(cur?.countries ?? []), liveCountry])],
        layers: [...new Set([...(cur?.layers ?? []), ...liveLayers])],
      }))
      setChanged(true)
      refreshLayers()
      setLiveNote(`Added ${shapes.length} shapes. Change or delete them freely; the live map is credited on your map.`)
      setLiveOpen(false)
    } catch (err) {
      setLiveNote(errorText(err))
    } finally {
      setLiveBusy(false)
    }
  }

  function currentFeatures(): Feature[] {
    return [...(drawRef.current ? fromDraw(drawRef.current.getSnapshot() as GeoJSONStoreFeatures[]) : []), ...keptRef.current]
  }

  // The map: created once the map's data is in (or at once for a new map)
  useEffect(() => {
    if (!boxRef.current) return
    let alive = true
    const map = new maplibregl.Map({ container: boxRef.current, style: styleFor('satellite'), center: [35, 32], zoom: 3, attributionControl: { compact: true } })
    map.addControl(new maplibregl.NavigationControl(), 'top-right')
    map.doubleClickZoom.disable() // double-click finishes a shape
    map.on('dblclick', () => {
      if (drawRef.current?.getModeState() === 'drawing') finishDrawing(map)
    })
    mapRef.current = map

    const ready = new Promise<void>((resolve) => map.once('load', () => resolve()))

    async function load() {
      if (startId === null) {
        await ready
        if (alive) startDraw(map, [])
        return
      }
      try {
        const m = await fetchMyMap(startId)
        if (!alive) return
        setTitle(m.title)
        setDescription(m.description ?? '')
        setVisibility(m.visibility)
        setSavedVisibility(m.visibility)
        setSlug(m.slug)
        setHiddenByAdmin(m.hidden_by_admin)
        setAllowCopy(m.allow_copy)
        setBasedOn(m.based_on)
        setSiteData(m.site_data)
        setBasemap(m.basemap)
        if (m.basemap !== 'satellite') map.setStyle(styleFor(m.basemap), { diff: false })
        await ready
        if (m.basemap !== 'satellite') await new Promise((r) => (map.isStyleLoaded() ? r(null) : map.once('style.load', () => r(null))))
        if (!alive) return
        if (m.center_lng !== null && m.center_lat !== null && m.zoom !== null) map.jumpTo({ center: [m.center_lng, m.center_lat], zoom: m.zoom })
        else fitToShapes(map, m.geojson)
        startDraw(map, m.geojson.features)
        setLoaded(true)
      } catch (err) {
        if (isLoggedOut(err)) {
          logout()
          navigate(`/community/login?next=/community/studio/${startId}`, true)
        } else setError(errorText(err))
      }
    }
    load()
    return () => {
      alive = false
      drawRef.current?.stop()
      drawRef.current = null
      map.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startId])

  // Satellite ↔ streets: a new style removes Terra Draw's layers, so restart it with the same shapes
  function changeBasemap(next: Basemap) {
    const map = mapRef.current
    if (!map || next === basemap) return
    const features = currentFeatures()
    keptRef.current = []
    drawRef.current?.stop()
    drawRef.current = null
    setSelected(null)
    setBasemap(next)
    setChanged(true)
    map.once('style.load', () => startDraw(map, features))
    map.setStyle(styleFor(next), { diff: false }) // a full load, so 'style.load' always fires
  }

  // ---------- The selected shape ----------

  function updateSelected(changes: Record<string, string | number | boolean>) {
    if (!selected || !drawRef.current) return
    drawRef.current.updateFeatureProperties(selected.id, changes)
    setSelected({ ...selected, props: { ...selected.props, ...changes } })
    setChanged(true)
  }

  function deleteSelected() {
    if (!selected || !drawRef.current) return
    drawRef.current.deselectFeature(selected.id)
    drawRef.current.removeFeatures([selected.id])
    setSelected(null)
    setChanged(true)
  }

  function pickColor(c: string) {
    colorRef.current = c
    setColor(c)
    if (!selected) return
    const mode = selected.props.mode
    if (mode === 'polygon') updateSelected({ fill: c, stroke: c })
    else if (mode === 'linestring') updateSelected({ stroke: c })
  }

  // ---------- Save ----------

  async function save() {
    const map = mapRef.current
    if (!map) return
    if (!title.trim()) {
      setError('Give the map a title first.')
      setPanelOpen(true)
      setTab('details')
      setSheetUp(true)
      return
    }
    const c = map.getCenter()
    const input: MapInput = {
      title: title.trim(),
      description,
      features: currentFeatures(),
      center_lng: Math.round(c.lng * 1e5) / 1e5,
      center_lat: Math.round(c.lat * 1e5) / 1e5,
      zoom: Math.round(map.getZoom() * 100) / 100,
      basemap,
      visibility,
      allow_copy: allowCopy,
      site_data: pendingSite,
    }
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const saved = mapId === null ? await createMap(input) : await updateMap(mapId, input)
      if (mapId === null) {
        setMapId(saved.id)
        window.history.replaceState(null, '', `/community/studio/${saved.id}`) // the address of this map, without reloading the editor
      }
      setSlug(saved.slug)
      setSavedVisibility(saved.visibility)
      setSiteData(saved.site_data)
      setPendingSite(null)
      setChanged(false)
      setMessage(saved.visibility === 'draft' ? 'Saved as a draft: only you can see it.' : 'Saved and shared.')
    } catch (err) {
      if (isLoggedOut(err)) setError('Your login expired. Log in again in another tab, then click Save again (your drawing is kept).')
      else setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  function leave() {
    if (changed && !window.confirm('Leave without saving? Your changes will be lost.')) return
    setChanged(false)
    navigate('/community/studio')
  }

  // ---------- Panel ----------

  const p = selected?.props ?? {}
  const hint = selected ? 'Change the shape below, or drag its corners on the map.' : TOOLS.find((t) => t.tool === tool)!.hint
  const shared = slug && savedVisibility !== 'draft'

  const status = busy ? 'Saving…' : !loaded ? 'Loading…' : changed || mapId === null ? 'Not saved' : 'All changes saved'
  const VIS_LABEL: Record<Visibility, string> = { draft: 'Draft', unlisted: 'Link only', public: 'Public' }

  return (
    <div className={panelOpen ? 'cm-editor ed' : 'cm-editor ed ed-folded'}>
      {/* The top bar: back to My maps, the map's name and state, undo / redo, save */}
      <header className="ed-bar">
        <button type="button" className="ed-back" onClick={leave} title="My maps">
          <span className="top-logo" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" />
              <circle cx="12" cy="9.5" r="2.5" />
            </svg>
          </span>
          <span className="ed-back-text">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 18l-6-6 6-6" />
            </svg>
            My maps
          </span>
        </button>
        <span className="ed-sep" aria-hidden="true" />
        <input
          className="ed-title"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value)
            setChanged(true)
          }}
          maxLength={120}
          placeholder="Untitled map"
          aria-label="Map title"
          dir="auto"
        />
        <span className={`ed-vis ed-vis-${savedVisibility}`}>{VIS_LABEL[savedVisibility]}</span>
        <span className={changed || mapId === null ? 'ed-status ed-unsaved' : 'ed-status'}>{status}</span>
        <span className="ed-gap" />
        <div className="ed-history">
          <button type="button" className="ed-icon-btn" disabled={!history.undo} onClick={() => drawRef.current?.undo()} title="Undo (Ctrl+Z)" aria-label="Undo">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />
            </svg>
          </button>
          <button type="button" className="ed-icon-btn" disabled={!history.redo} onClick={() => drawRef.current?.redo()} title="Redo (Ctrl+Y)" aria-label="Redo">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3" />
            </svg>
          </button>
        </div>
        {shared && (
          <button
            type="button"
            className="cm-btn ed-share-btn"
            onClick={() => {
              setPanelOpen(true)
              setTab('share')
              setSheetUp(true)
            }}
          >
            Share
          </button>
        )}
        <button type="button" className="cm-btn cm-btn-primary ed-save" onClick={save} disabled={busy || !loaded}>
          {busy ? 'Saving…' : changed || mapId === null ? 'Save' : 'Saved ✓'}
        </button>
      </header>

      <div className="ed-main">
        <aside className={sheetUp ? 'ed-panel up' : 'ed-panel'} aria-label="Map editor">
          <button type="button" className="side-handle" aria-label={sheetUp ? 'Lower the panel' : 'Pull up the panel'} onClick={() => setSheetUp((u) => !u)}>
            <span />
          </button>
          <nav className="side-tabs" aria-label="Editor">
            {(
              [
                ['draw', 'Draw'],
                ['details', 'Details'],
                ['share', 'Share'],
              ] as const
            ).map(([t, label]) => (
              <button
                key={t}
                type="button"
                className={tab === t ? 'side-tab active' : 'side-tab'}
                aria-current={tab === t ? 'page' : undefined}
                onClick={() => {
                  setTab(t)
                  setSheetUp(true)
                }}
              >
                {label}
              </button>
            ))}
            <button type="button" className="side-fold" onClick={() => setPanelOpen(false)} title="Hide panel" aria-label="Hide panel">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <path d="M9 4v16M15 10l-2 2 2 2" />
              </svg>
            </button>
          </nav>

          <div className="ed-body">
            {!loaded && !error && <p className="cm-muted">Loading…</p>}
            {hiddenByAdmin && <p className="cm-error">An admin took this map down: only you can see it.</p>}
            {error && <p className="cm-error">{error}</p>}
            {message && <p className="cm-success">{message}</p>}

            {tab === 'draw' && (
              <>
            {/* Start from (or add) the site's live map: frontlines, bases, events */}
            <div className={liveOpen ? 'ed-live open' : 'ed-live'}>
              <button type="button" className="ed-live-head" onClick={() => setLiveOpen((o) => !o)} aria-expanded={liveOpen}>
                <span className="ed-live-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" />
                    <path d="M9 4v14M15 6v14" />
                  </svg>
                </span>
                <span>
                  <strong>Add from the live map</strong>
                  <span className="cm-muted">Copy frontlines, bases or events, then change them</span>
                </span>
                <svg className="ed-live-chev" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
              {liveOpen && (
                <div className="ed-live-body">
                  <label className="cm-field">
                    Country
                    <select value={liveCountry} onChange={(e) => setLiveCountry(e.target.value)}>
                      <option value="ALL">The whole map</option>
                      {countries.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.name_en}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="ed-live-layers" role="group" aria-label="Layers to copy">
                    {(Object.keys(SITE_LAYER_LABELS) as SiteLayer[]).map((l) => (
                      <label key={l}>
                        <input
                          type="checkbox"
                          checked={liveLayers.includes(l)}
                          onChange={(e) => setLiveLayers((cur) => (e.target.checked ? [...cur, l] : cur.filter((x) => x !== l)))}
                        />
                        {SITE_LAYER_LABELS[l]}
                      </label>
                    ))}
                  </div>
                  <button type="button" className="cm-btn cm-btn-primary" onClick={addFromLiveMap} disabled={liveBusy || !loaded || !liveLayers.length}>
                    {liveBusy ? 'Copying…' : 'Add to my map'}
                  </button>
                  <p className="cm-hint">The live map will be credited on your map.</p>
                </div>
              )}
              {liveNote && <p className="cm-hint ed-live-note">{liveNote}</p>}
            </div>

            {layers.length > 0 && (
              <>
                <div className="cm-section-title">Layers</div>
                <ul className="ed-layers">
                  {layers.map((l) => (
                    <li key={l.name}>
                      <span className="ed-layer-name" dir="auto">
                        {l.name}
                      </span>
                      <span className="ed-layer-count">{l.count}</span>
                      <button type="button" className="ed-icon-btn ed-layer-del" onClick={() => deleteLayer(l.name)} title={`Delete "${l.name}"`} aria-label={`Delete the layer ${l.name}`}>
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
                        </svg>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}

            <div className="cm-section-title">Tools</div>
            <div className="cm-tools">
              {TOOLS.map((t) => (
                <button key={t.tool} type="button" className={tool === t.tool ? 'cm-tool active' : 'cm-tool'} onClick={() => chooseTool(t.tool)} title={t.label}>
                  <span className="cm-tool-icon">
                    <ToolIcon tool={t.tool} />
                  </span>
                  {t.label}
                </button>
              ))}
            </div>
            <div className="cm-section-title">Colour</div>
            <div className="cm-colors" role="group" aria-label="Color">
              {COLORS.map((c) => (
                <button key={c} type="button" className={color === c ? 'cm-color active' : 'cm-color'} style={{ background: c }} onClick={() => pickColor(c)} aria-label={`Color ${c}`} />
              ))}
            </div>
            <p className="cm-hint">{hint}</p>
            {drawing && (
            <div className="cm-row">
              {(
                <>
                  <button type="button" className="cm-btn cm-btn-small" onClick={() => mapRef.current && finishDrawing(mapRef.current)}>
                    Finish
                  </button>
                  <button type="button" className="cm-btn cm-btn-small" onClick={() => mapRef.current && cancelDrawing(mapRef.current)}>
                    Cancel
                  </button>
                </>
              )}
            </div>
            )}

            {selected ? (
              <div className="cm-selected">
                <div className="cm-section-title">
                  {p.mode === 'polygon' ? 'Area' : p.mode === 'linestring' ? 'Line' : p.icon === 'text' ? 'Label' : 'Marker'}
                </div>
                <label className="cm-field">
                  {p.icon === 'text' ? 'Text' : 'Name'}
                  <input value={p.name ?? ''} onChange={(e) => updateSelected({ name: e.target.value })} maxLength={200} dir="auto" autoFocus={p.icon === 'text'} />
                </label>
                <label className="cm-field">
                  Description <span className="cm-muted">(shown when clicked)</span>
                  <textarea value={p.description ?? ''} onChange={(e) => updateSelected({ description: e.target.value })} maxLength={2000} rows={2} dir="auto" />
                </label>
                {p.mode === 'polygon' && (
                  <>
                    <label className="cm-field">
                      Fill: {Math.round((p['fill-opacity'] ?? 0.35) * 100)}%
                      <input type="range" min={0} max={1} step={0.05} value={p['fill-opacity'] ?? 0.35} onChange={(e) => updateSelected({ 'fill-opacity': Number(e.target.value) })} />
                    </label>
                    <label className="cm-field">
                      Border: {p['stroke-width'] ?? 1.5} px
                      <input type="range" min={0} max={8} step={0.5} value={p['stroke-width'] ?? 1.5} onChange={(e) => updateSelected({ 'stroke-width': Number(e.target.value) })} />
                    </label>
                  </>
                )}
                {p.mode === 'linestring' && (
                  <>
                    <label className="cm-field">
                      Line type
                      <select
                        value={p.tactical || (p.arrow ? 'arrow' : '')}
                        onChange={(e) => {
                          const v = e.target.value
                          if (v === 'arrow') updateSelected({ tactical: '', arrow: true })
                          else if (v === '') updateSelected({ tactical: '', arrow: false })
                          else updateSelected({ tactical: v, arrow: false, ...(v === 'axis' && !p['axis-width'] ? { 'axis-width': 3 } : {}) })
                        }}
                      >
                        <option value="">Line</option>
                        <option value="arrow">Arrow</option>
                        {TACTICAL_TYPES.filter((t) => t.value).map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {p.tactical === 'axis' ? (
                      <label className="cm-field">
                        Arrow width: {p['axis-width'] ?? 3} km
                        <input type="range" min={0.5} max={50} step={0.5} value={p['axis-width'] ?? 3} onChange={(e) => updateSelected({ 'axis-width': Number(e.target.value) })} />
                      </label>
                    ) : (
                      <label className="cm-field">
                        Width: {p['stroke-width'] ?? 3} px
                        <input type="range" min={0.5} max={12} step={0.5} value={p['stroke-width'] ?? 3} onChange={(e) => updateSelected({ 'stroke-width': Number(e.target.value) })} />
                      </label>
                    )}
                    {p.tactical === 'boundary' && (
                      <label className="cm-field">
                        Between units of size
                        <select value={p.echelon ?? ''} onChange={(e) => updateSelected({ echelon: e.target.value })}>
                          <option value="">No mark</option>
                          {ECHELONS.filter((x) => x.value !== 'none').map((x) => (
                            <option key={x.value} value={x.value}>
                              {x.label} ({x.mark})
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </>
                )}
                {p.mode === 'point' && (
                  <label className="cm-field">
                    Kind
                    <select value={p.icon ?? 'text'} onChange={(e) => updateSelected({ icon: e.target.value })}>
                      <option value="text">Label (text only)</option>
                      <option value="fighting">Fighting</option>
                      <option value="explosion">Explosion</option>
                      <option value="base">Base / military site</option>
                    </select>
                  </label>
                )}
                <button type="button" className="cm-btn cm-btn-small cm-btn-danger" onClick={deleteSelected}>
                  Delete this shape
                </button>
              </div>
            ) : (
              <p className="cm-hint ed-empty">Click a shape on the map to change its name, colour and style.</p>
            )}
              </>
            )}

            {tab === 'details' && (
              <>
                <label className="cm-field">
                  Title
                  <input
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value)
                      setChanged(true)
                    }}
                    maxLength={120}
                    placeholder="e.g. The battle of …, 2026"
                    dir="auto"
                  />
                </label>
                {(basedOn || siteData || pendingSite) && (
                  <>
                    <div className="cm-section-title">Credit</div>
                    <Credit
                      basedOn={basedOn}
                      siteData={siteData || pendingSite ? { countries: [...new Set([...(siteData?.countries ?? []), ...(pendingSite?.countries ?? [])])], layers: [...new Set([...(siteData?.layers ?? []), ...(pendingSite?.layers ?? [])])], at: siteData?.at ?? new Date().toISOString() } : null}
                      countryName={(c) => countries.find((x) => x.code === c)?.name_en ?? c}
                    />
                    <p className="cm-hint">Shown on your map. It stays, as the source's credit.</p>
                  </>
                )}
                <label className="cm-field">
                  Description <span className="cm-muted">(optional)</span>
                  <textarea
                    value={description}
                    onChange={(e) => {
                      setDescription(e.target.value)
                      setChanged(true)
                    }}
                    maxLength={5000}
                    rows={4}
                    dir="auto"
                  />
                </label>
            <div className="cm-section-title">Map</div>
            <div className="cm-segment" role="group" aria-label="Background">
              {(['satellite', 'streets'] as const).map((b) => (
                <button key={b} type="button" className={basemap === b ? 'active' : ''} onClick={() => changeBasemap(b)}>
                  {b === 'satellite' ? 'Satellite' : 'Streets'}
                </button>
              ))}
            </div>

            <p className="cm-hint">The map opens where you are looking now when you save.</p>
              </>
            )}

            {tab === 'share' && (
              <>
            <div className="cm-section-title">Who can see it</div>
            <div className="cm-visibility">
              {VISIBILITY.map((v) => (
                <label key={v.value} className={visibility === v.value ? 'active' : ''}>
                  <input
                    type="radio"
                    name="visibility"
                    checked={visibility === v.value}
                    onChange={() => {
                      setVisibility(v.value)
                      setChanged(true)
                    }}
                  />
                  <span>
                    <strong>{v.label}</strong>
                    <span className="cm-muted"> — {v.hint}</span>
                  </span>
                </label>
              ))}
            </div>
            {visibility !== savedVisibility && <p className="cm-hint">Click Save to apply this.</p>}
            <label className="ed-switch">
              <input
                type="checkbox"
                checked={allowCopy}
                onChange={(e) => {
                  setAllowCopy(e.target.checked)
                  setChanged(true)
                }}
              />
              <span>
                <strong>Let others copy this map</strong>
                <span className="cm-muted">They get their own copy to change, and your map is credited on it.</span>
              </span>
            </label>

            {shared && (
              <div className="cm-share">
                <div className="cm-section-title">Link to share</div>
                <input readOnly value={mapLink(slug)} onFocus={(e) => e.target.select()} />
                <ShareButtons slug={slug} title={title} />
                <a href={`/m/${slug}`} onClick={onLink} className="cm-small">
                  Open the shared map →
                </a>
              </div>
            )}
            {!shared && <p className="cm-hint">Choose Link only or Public and save: the link to share appears here.</p>}
              </>
            )}
          </div>
        </aside>

        <div className="ed-map-area">
          <div ref={boxRef} className="cm-editor-map" />
          {!panelOpen && (
            <button type="button" className="side-unfold ed-unfold" onClick={() => setPanelOpen(true)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <path d="M9 4v16M13 10l2 2-2 2" />
              </svg>
              Show panel
            </button>
          )}
          {/* The tool in use and what to do, over the map */}
          {tool !== 'select' && (
            <div className="ed-tip" role="status">
              <strong>{TOOLS.find((t) => t.tool === tool)!.label}</strong> {hint}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
