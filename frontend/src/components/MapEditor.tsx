import { useEffect, useRef, useState, type ReactNode } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { GeoJSONStoreFeatures, TerraDraw } from 'terra-draw'
import turfArea from '@turf/area'
import turfLength from '@turf/length'
import { fetchAllLayers, saveLayer, setLayerHidden } from '../api/admin'
import { fetchSides } from '../api/sides'
import { getErrorMessage, isUnauthorized } from '../api/client'
import { AREA_TOOL_MODES, HELPER_MODES, cancelDrawing, createDraw, editableShapes, finishDrawing, fromDraw, toDrawFeatures } from '../map/drawTools'
import { DEFAULT_COLOR, enableShapePopups } from '../map/shapesLayer'
import { ALL, countryName } from '../map/filters'
import SidePicker from './SidePicker'
import IconPicker from './IconPicker'
import GisTools from './GisTools'
import { TACTICAL_TYPES } from '../map/tactical'
import { ECHELONS } from '../map/milsymbols'
import type { MapLayer, Side } from '../types'
import { noSide } from '../types/layers'
import { areaKm2, km2, signedKm2 } from './admin/layerShapes'

interface Props {
  map: maplibregl.Map
  country: string // the country tab that is open ("YE"), or ALL
  onEditingChange: (layerName: string | null) => void // tells the map which layer to hide while editing
  onSaved: () => Promise<void> // reloads the public map's layers after a save / hide / show
  bases: [number, number][] // [lng, lat] of the bases and events, for the GIS tools ("count inside")
  events: [number, number][]
  // The admin's layer editor (Frontlines → Edit on map): open this layer at once (an existing one, or a new
  // name with its side), and call onDone when it is saved or left. Without it: the panel on the public map.
  startLayer?: { name: string; side: Side }
  onDone?: (saved: boolean) => void
  onDirty?: (changed: boolean) => void // there are changes not saved yet (to warn before leaving)
  // The layer editor's own parts of the floating layer panel: its title (back button, name) and the previous-version toggle
  panelTop?: ReactNode
  panelBottom?: ReactNode
}

// 'gis' = a GIS tool (pick, box select, measure, split) is using the map
type Tool = 'select' | 'area' | 'rect' | 'circle' | 'freehand' | 'line' | 'arrow' | 'fighting' | 'explosion' | 'text' | 'gis'

// Each tool uses one Terra Draw mode. The hint explains how to use it.
const TOOLS: { tool: Tool; label: string; mode: string; hint: string }[] = [
  { tool: 'select', label: 'Select', mode: 'select', hint: 'Click a shape to change it.' },
  { tool: 'area', label: 'Area', mode: 'polygon', hint: 'Click to add corners. Double-click (or Enter) to finish. Esc cancels.' },
  { tool: 'rect', label: 'Rectangle', mode: 'rectangle', hint: 'Click one corner, then the opposite corner.' },
  { tool: 'circle', label: 'Circle', mode: 'circle', hint: 'Click the center, move out, click again for the size.' },
  { tool: 'freehand', label: 'Freehand', mode: 'freehand', hint: 'Click, draw the outline by moving the mouse, click again to finish.' },
  { tool: 'line', label: 'Line', mode: 'linestring', hint: 'Click to add points. Double-click (or Enter) to finish. Esc cancels.' },
  { tool: 'arrow', label: 'Arrow', mode: 'linestring', hint: 'Like a line: double-click (or Enter) to finish. The arrowhead goes at the last point.' },
  { tool: 'fighting', label: 'Fighting', mode: 'point', hint: 'Click where the fighting is.' },
  { tool: 'explosion', label: 'Explosion', mode: 'point', hint: 'Click where the explosion was.' },
  { tool: 'text', label: 'Text', mode: 'point', hint: 'Click where the text goes, then type it in the panel.' },
]

// The layer editor's toolbar (like Google My Maps): one button per group. The button uses the group's
// last chosen tool, and its small arrow opens the group's other tools.
type Group = 'select' | 'area' | 'line' | 'point'
const GROUPS: { group: Group; label: string; tools: Tool[] }[] = [
  { group: 'select', label: 'Select', tools: ['select'] },
  { group: 'area', label: 'Areas', tools: ['area', 'rect', 'circle', 'freehand'] },
  { group: 'line', label: 'Lines', tools: ['line', 'arrow'] },
  { group: 'point', label: 'Points', tools: ['fighting', 'explosion', 'text'] },
]

// The icon of each tool (a 24 × 24 stroke drawing)
const TOOL_ICONS: Record<Tool, string> = {
  select: 'M5 3l14 8-6 2-2 6z',
  area: 'M4 7l8-4 8 5-2 11H7z',
  rect: 'M4 6h16v12H4z',
  circle: 'M12 4a8 8 0 100 16 8 8 0 000-16z',
  freehand: 'M4 15c2-6 5-9 8-6s1 8 4 8 4-5 4-9',
  line: 'M4 19L20 5',
  arrow: 'M4 19L19 5M11 5h8v8',
  fighting: 'M6 6l12 12M18 6L6 18',
  explosion: 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z',
  text: 'M5 6h14M12 6v13M9 19h6',
  gis: 'M4 6h16M4 12h16M4 18h10',
}

// The name a shape shows in the layer panel when it has none
function shapeKind(p: Record<string, unknown>): Tool {
  if (p.mode === 'polygon') return 'area'
  if (p.mode === 'linestring') return p.arrow === true || p.tactical === 'axis' ? 'arrow' : 'line'
  if (p.icon === 'fighting' || p.icon === 'text') return p.icon
  return 'explosion'
}
const KIND_NAME: Partial<Record<Tool, string>> = { area: 'Area', line: 'Line', arrow: 'Arrow', fighting: 'Fighting', explosion: 'Explosion', text: 'Text' }

function ToolIcon({ tool, color }: { tool: Tool; color?: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color ?? 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={TOOL_ICONS[tool]} />
    </svg>
  )
}

// The corners of a shape, as [lng, lat]
function cornersOf(geometry: GeoJSONStoreFeatures['geometry']): [number, number][] {
  if (geometry.type === 'Point') return [geometry.coordinates as [number, number]]
  if (geometry.type === 'Polygon') return geometry.coordinates[0] as [number, number][]
  return geometry.coordinates as [number, number][]
}

// How a new shape looks, depending on the tool that drew it. color = the side's color.
function defaultProps(tool: Tool, color: string) {
  if (tool === 'area' || tool === 'rect' || tool === 'circle' || tool === 'freehand') return { fill: color, stroke: color, 'fill-opacity': 0.35, 'stroke-width': 1.5 }
  if (tool === 'line') return { stroke: color, 'stroke-width': 3, arrow: false }
  if (tool === 'arrow') return { stroke: color, 'stroke-width': 4, arrow: true }
  return { icon: tool } // fighting / explosion / text
}

// Shown while a shape is selected
const SELECTED_HINT = 'Drag a white corner to move it. Drag a small dot to add a corner. Right-click a corner to delete it.'

// Today's local date as "2026-10-29" (en-CA = year-month-day). Asked each time, never kept:
// a page left open past midnight must not save with yesterday's date.
function todayText(): string {
  return new Date().toLocaleDateString('en-CA')
}

// The admin's editing panel on the map. Only shown when an admin is logged in.
export default function MapEditor({ map, country: tabCountry, onEditingChange, onSaved, bases, events, startLayer, onDone, onDirty, panelTop, panelBottom }: Props) {
  const drawRef = useRef<TerraDraw | null>(null)
  const toolRef = useRef<Tool>('select') // the 'finish' event needs the current tool
  const colorRef = useRef(DEFAULT_COLOR) // the side's color, for new shapes (the 'finish' event needs it too)
  const keptRef = useRef<GeoJSONStoreFeatures[]>([]) // shapes Terra Draw can't edit: saved unchanged
  const dblClickRef = useRef<(() => void) | null>(null) // the double-click listener, to remove it when editing stops
  const justDrawnRef = useRef(false) // true while selecting a shape that was just drawn (don't zoom then)
  const startRef = useRef({ km2: 0, shapes: 0 }) // the layer as it was when opened: for "+18 km², 2 shapes" before saving
  const startedRef = useRef(false) // startLayer was opened (only once)
  const [note, setNote] = useState('') // "what changed", saved with the version
  const [layersLoaded, setLayersLoaded] = useState(false)

  const [layers, setLayers] = useState<MapLayer[]>([]) // every layer, hidden ones too (the public map has only the shown ones)
  const [editing, setEditing] = useState<string | null>(null) // name of the layer being edited
  const [creating, setCreating] = useState(false) // the "New layer" form is open
  const [pick, setPick] = useState('') // layer name typed / chosen before editing
  const [sides, setSides] = useState<Side[]>([])
  const [country, setCountry] = useState('') // e.g. YE
  const [sideId, setSideId] = useState<number | null>(null)
  const [tool, setTool] = useState<Tool>('select')
  const [selected, setSelected] = useState<{ id: string | number; props: Record<string, any> } | null>(null)
  const [pickedDate, setPickedDate] = useState<string | null>(null) // null = today (the admin picked no other day)
  const date = pickedDate ?? todayText()
  const [changed, setChanged] = useState(false)
  const [drawing, setDrawing] = useState(false) // a shape is being drawn right now (not finished yet)
  const [history, setHistory] = useState({ undo: false, redo: false }) // can undo / redo?
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  // The layer editor's look (startLayer given)
  const [rev, setRev] = useState(0) // counts changes to the shapes, so the panel's list and the shape's card follow them
  const [menu, setMenu] = useState<Group | null>(null) // the toolbar group whose tools are listed
  const [groupTool, setGroupTool] = useState<Record<Group, Tool>>({ select: 'select', area: 'area', line: 'line', point: 'fighting' })
  const [gisOpen, setGisOpen] = useState(false)
  const [styleOpen, setStyleOpen] = useState(false) // the shape card's Style part
  const [noteOpen, setNoteOpen] = useState(false) // the save bar's "What changed" box
  const [cardPos, setCardPos] = useState<{ id: string | number; x: number; y: number; maxH: number } | null>(null)

  // Something in the drawing changed (a shape drawn, moved, restyled, deleted, undone…)
  function touched() {
    setChanged(true)
    setRev((r) => r + 1)
  }

  // If the page closes while editing, remove the drawing tool from the map. The admin's layer editor removes
  // its map first, and the drawing tool then can't find its sources: nothing is left to clean up then.
  useEffect(
    () => () => {
      try {
        drawRef.current?.stop()
      } catch {
        // the map is already gone
      }
    },
    [],
  )

  // The sides, for the country → side choice
  useEffect(() => {
    fetchSides()
      .then(setSides)
      .catch((err) => setError(getErrorMessage(err)))
    loadLayers()
  }, [])

  // The admin's list of layers (hidden ones too)
  async function loadLayers() {
    try {
      setLayers(await fetchAllLayers())
      setLayersLoaded(true)
    } catch (err) {
      setError(isUnauthorized(err) ? 'Your login expired. Log in again on /admin.' : getErrorMessage(err))
    }
  }

  // After a save / hide / show: the editor's list and the public map both change
  async function reloadAll() {
    await Promise.all([loadLayers(), onSaved()])
  }

  // Hide a layer from the public map, or show it again
  async function toggleHidden(layer: MapLayer) {
    setError('')
    try {
      await setLayerHidden(layer.name, !layer.hidden)
      await reloadAll()
    } catch (err) {
      setError(isUnauthorized(err) ? 'Your login expired. Log in again on /admin.' : getErrorMessage(err))
    }
  }

  // No side chosen = a layer without a side (needs the country only)
  const side = sides.find((s) => s.id === sideId) ?? (country.length === 2 ? noSide(country) : undefined)


  function chooseTool(next: Tool) {
    toolRef.current = next
    setTool(next)
    setSelected(null)
    drawRef.current?.setMode(TOOLS.find((t) => t.tool === next)!.mode)
  }

  // A GIS tool takes the map (its own mode), or gives it back (null → Select)
  function gisMode(mode: string | null) {
    if (mode === null) {
      if (toolRef.current === 'gis') chooseTool('select')
      return
    }
    toolRef.current = 'gis'
    setTool('gis')
    setSelected(null)
    drawRef.current?.setMode(mode)
  }

  // Open a layer in the editor: an existing one (its Edit button), or a new one (the New layer form)
  function startEditing(name: string, layerSide: Side | undefined) {
    if (!name || !layerSide) return
    setCountry(layerSide.country_code)
    setSideId(layerSide.id)
    colorRef.current = layerSide.color
    const layer = layers.find((l) => l.name === name) // existing layer, or undefined = new layer

    const draw = createDraw(map)
    draw.start()

    // Put the layer's shapes into the editor. Shapes Terra Draw refuses (e.g. areas with holes) are kept aside.
    startRef.current = { km2: areaKm2(layer?.geojson.features ?? []), shapes: layer?.geojson.features.length ?? 0 }
    setNote('')
    const features = toDrawFeatures(layer?.geojson.features ?? [], () => draw.getFeatureId())
    const results = draw.addFeatures(features)
    keptRef.current = features.filter((_, i) => !results[i].valid)
    draw.clearUndoRedoHistory() // loading the layer is not something to undo

    // A shape was drawn or changed
    draw.on('finish', (id, context) => {
      const mode = draw.getSnapshotFeature(id)?.properties.mode as string | undefined
      if (mode && HELPER_MODES.includes(mode)) return // a GIS helper shape: the GIS tools handle it and remove it
      touched()
      if (context.action !== 'draw') return
      // Rectangle / circle / freehand: becomes a normal area (only areas, lines and pins are saved and editable)
      if (mode && AREA_TOOL_MODES.includes(mode)) {
        const shape = draw.getSnapshotFeature(id)!
        draw.removeFeatures([id])
        const [area] = toDrawFeatures([{ type: 'Feature', geometry: shape.geometry, properties: {} }], () => draw.getFeatureId())
        if (!draw.addFeatures([area])[0].valid) return
        id = area.id!
      }
      // New shape: give it its look, then select it so the admin can name it
      draw.updateFeatureProperties(id, defaultProps(toolRef.current, colorRef.current))
      chooseTool('select')
      justDrawnRef.current = true
      draw.selectFeature(id)
      justDrawnRef.current = false
    })
    draw.on('select', (id) => {
      setSelected({ id, props: { ...draw.getSnapshotFeature(id)?.properties } })
      if (!justDrawnRef.current) zoomToIfSmall(id, draw)
    })
    draw.on('deselect', () => setSelected(null))

    // Drawing started / stopped → show or hide the Finish and Cancel buttons
    draw.on('change', () => setDrawing(draw.getModeState() === 'drawing'))

    // Something was done, undone or redone
    draw.on('history', () => {
      setHistory({ undo: draw.canUndo(), redo: draw.canRedo() })
      touched()
      // After an undo the selected shape may have changed or be gone: read it again
      setSelected((current) => {
        const feature = current && draw.getSnapshotFeature(current.id)
        return feature ? { id: current.id, props: { ...feature.properties } } : null
      })
    })

    // Double-click finishes an area / line (instead of zooming the map)
    map.doubleClickZoom.disable()
    dblClickRef.current = () => {
      if (draw.getModeState() === 'drawing') finishDrawing(map)
    }
    map.on('dblclick', dblClickRef.current)

    drawRef.current = draw
    enableShapePopups(false) // no popups while drawing
    setEditing(name)
    setCreating(false)
    onEditingChange(name)
    setChanged(false)
    setError('')
    setMessage(keptRef.current.length > 0 ? `${keptRef.current.length} shapes can't be edited here. They will be kept as they are.` : '')
    chooseTool('select')
  }

  function stopEditing() {
    if (dblClickRef.current) map.off('dblclick', dblClickRef.current)
    dblClickRef.current = null
    map.doubleClickZoom.enable()
    drawRef.current?.stop()
    drawRef.current = null
    keptRef.current = []
    enableShapePopups(true)
    setEditing(null)
    setSelected(null)
    setDrawing(false)
    setHistory({ undo: false, redo: false })
    onEditingChange(null)
  }

  // A shape that looks tiny (zoomed out far) has its corners on top of each other: zoom in so they spread out
  function zoomToIfSmall(id: string | number, draw: TerraDraw) {
    const geometry = draw.getSnapshotFeature(id)?.geometry
    if (!geometry || geometry.type === 'Point') return
    const coords = (geometry.type === 'Polygon' ? geometry.coordinates[0] : geometry.coordinates) as [number, number][]
    const box = new maplibregl.LngLatBounds(coords[0], coords[0])
    coords.forEach((c) => box.extend(c))

    const a = map.project(box.getSouthWest())
    const b = map.project(box.getNorthEast())
    const size = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), 1) // in pixels
    if (size >= 100) return

    // Each zoom level doubles the size on screen: zoom in until the shape is about 300 px wide
    const zoom = Math.min(map.getZoom() + Math.log2(300 / size), 13)
    map.easeTo({ center: box.getCenter(), zoom, duration: 500 })
  }

  // Change the selected shape (name, color, arrow…)
  function updateSelected(changes: Record<string, string | number | boolean>) {
    if (!selected || !drawRef.current) return
    drawRef.current.updateFeatureProperties(selected.id, changes)
    setSelected({ ...selected, props: { ...selected.props, ...changes } })
    touched()
  }

  function deleteSelected() {
    if (!selected || !drawRef.current) return
    drawRef.current.deselectFeature(selected.id)
    drawRef.current.removeFeatures([selected.id])
    setSelected(null)
    touched()
  }

  async function save() {
    if (!drawRef.current || !editing || sideId === null) return
    const features = [...fromDraw(drawRef.current.getSnapshot()), ...fromDraw(keptRef.current)]
    if (features.length === 0) {
      setError('Draw at least one shape before saving.')
      return
    }

    const saveDate = pickedDate ?? todayText() // today = the moment of the click, not when the page was drawn
    setBusy(true)
    setError('')
    try {
      const result = await saveLayer({ name: editing, side_id: sideId || null, country: sideId ? undefined : country, date: saveDate, features, note: note.trim() || undefined })
      await reloadAll() // reload the layers, so the map shows the new version
      stopEditing()
      setMessage(`${result.replaced ? 'Replaced' : 'Saved'} "${editing}" for ${saveDate}.`)
      onDone?.(true)
    } catch (err) {
      // Login expired: keep the drawing, so nothing is lost
      if (isUnauthorized(err)) setError('Your login expired. Log in again on /admin in a new tab, then click Save again.')
      else setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  function cancel() {
    if (changed && !window.confirm('Leave without saving? Your changes will be lost.')) return
    stopEditing()
    setMessage('')
    onDone?.(false)
  }

  // Tell the layer editor when there is something to lose
  useEffect(() => {
    onDirty?.(changed && editing !== null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changed, editing])

  // The admin's layer editor: open its layer as soon as the layers are here (once)
  useEffect(() => {
    if (!startLayer || startedRef.current || !layersLoaded) return
    startedRef.current = true
    startEditing(startLayer.name, startLayer.side)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layersLoaded])

  // The layer editor: the selected shape's card sits beside the shape, and follows it when the map moves
  const selectedId = selected?.id
  useEffect(() => {
    if (!startLayer || selectedId === undefined) return // the card shows only for the shape it was placed for
    const place = () => {
      const geometry = drawRef.current?.getSnapshotFeature(selectedId)?.geometry
      if (!geometry) return setCardPos(null)
      const points = cornersOf(geometry).map((c) => map.project(c))
      const minX = Math.min(...points.map((q) => q.x))
      const maxX = Math.max(...points.map((q) => q.x))
      const minY = Math.min(...points.map((q) => q.y))
      const box = map.getContainer()
      const W = box.clientWidth
      const H = box.clientHeight
      const cardW = 300
      const left = W > 900 ? 376 : 12 // right of the layer panel
      let x = maxX + 16 // right of the shape, else left of it
      if (x + cardW > W - 12) x = minX - cardW - 16
      x = Math.max(left, Math.min(x, W - cardW - 12))
      const y = Math.max(72, Math.min(minY, H - 440)) // room for the card with its Style part open
      setCardPos({ id: selectedId, x, y, maxH: H - y - 12 })
    }
    place()
    map.on('move', place)
    return () => {
      map.off('move', place)
    }
  }, [map, startLayer, selectedId, rev])

  // A toolbar menu closes when the admin clicks anywhere else
  useEffect(() => {
    if (!menu) return
    const close = (e: MouseEvent) => {
      if (!(e.target as Element).closest?.('.mm-group')) setMenu(null)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [menu])

  // ---------- Not editing: the open country's layers ----------
  if (!editing) {
    // Layer names ignore upper / lower case (like the database)
    const exists = layers.some((l) => l.name.toLowerCase() === pick.trim().toLowerCase())
    const countryLayers = layers.filter((l) => l.country_code === tabCountry)
    // Grouped by side: { "Houthis": [layer, layer], … }
    const bySide = new Map<number, MapLayer[]>() // 0 = layers without a side
    for (const l of countryLayers) bySide.set(l.side_id ?? 0, [...(bySide.get(l.side_id ?? 0) ?? []), l])

    return (
      <div className="map-panel editor">
        <div className="editor-title">Edit map</div>

        {tabCountry === ALL ? (
          <p className="editor-note">Choose a country tab at the top to see its layers.</p>
        ) : (
          <>
            <div className="editor-note">{countryName(tabCountry)}: {countryLayers.length} layers</div>
            {[...bySide.values()].map((sideLayers) => (
              <div key={sideLayers[0].side_id ?? 0} className="editor-side">
                <div className="editor-side-name">
                  <span className="side-dot" style={{ background: sideLayers[0].side_color }} /> {sideLayers[0].side_name ?? 'No side'}
                </div>
                {sideLayers
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((l) => (
                    <div key={l.id} className={l.hidden ? 'editor-layer hidden' : 'editor-layer'}>
                      <span className="editor-layer-name" title={`${l.name} · ${l.snapshot_date}`}>
                        <bdi>{l.name}</bdi>
                      </span>
                      <button
                        className="btn btn-small btn-ghost"
                        title={l.hidden ? 'Hidden from visitors. Click to show it on the map.' : 'Click to hide it from visitors.'}
                        onClick={() => toggleHidden(l)}
                      >
                        {l.hidden ? 'Show' : 'Hide'}
                      </button>
                      <button
                        className="btn btn-small btn-ghost"
                        onClick={() => startEditing(l.name, l.side_id === null ? noSide(l.country_code) : sides.find((s) => s.id === l.side_id))}
                      >
                        Edit
                      </button>
                    </div>
                  ))}
              </div>
            ))}
          </>
        )}

        {/* A new layer: name + country + side */}
        {!creating ? (
          <button
            className="btn btn-small"
            onClick={() => {
              setCreating(true)
              setPick('')
              setCountry(tabCountry === ALL ? '' : tabCountry)
              setSideId(null)
            }}
          >
            + New layer
          </button>
        ) : (
          <div className="editor-section">
            <input value={pick} onChange={(e) => setPick(e.target.value)} placeholder="New layer name, e.g. Taiz front" />
            <SidePicker
              sides={sides}
              country={country}
              sideId={sideId}
              onCountryChange={setCountry}
              onSideChange={setSideId}
              onSideCreated={(s) => setSides([...sides, s])}
            />
            {exists && <p className="editor-note">A layer with this name already exists: use its Edit button.</p>}
            <div className="editor-actions">
              <button className="btn btn-small" onClick={() => startEditing(pick.trim(), side)} disabled={!pick.trim() || !side || exists}>
                Create
              </button>
              <button className="btn btn-small btn-ghost" onClick={() => setCreating(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {error && <p className="error">{error}</p>}
        {message && <p className="editor-note">{message}</p>}
      </div>
    )
  }

  // ---------- Editing ----------
  const p = selected?.props

  // The selected shape's look: color, thickness, opacity, line type… (the public map's panel and the layer editor's card)
  const styleFields = p && (
    <>
      {p.mode !== 'point' && (
        <label>
          Color
          <input
            type="color"
            value={p.stroke ?? p.fill ?? DEFAULT_COLOR}
            onChange={(e) =>
              updateSelected(p.mode === 'polygon' ? { fill: e.target.value, stroke: e.target.value } : { stroke: e.target.value })
            }
          />
        </label>
      )}

      {/* Border of an area / thickness of a line: 0.5 (thin) to 10 (thick).
          With no width saved: 1.5 for an area's border, 3 for a line (the same as on the map). */}
      {p.mode !== 'point' && (
        <label>
          {p.mode === 'polygon' ? 'Border thickness' : 'Line thickness'}: {p['stroke-width'] ?? (p.mode === 'polygon' ? 1.5 : 3)}
          <input
            type="range"
            min={p.mode === 'polygon' ? 0 : 0.5}
            max={10}
            step={0.5}
            value={p['stroke-width'] ?? (p.mode === 'polygon' ? 1.5 : 3)}
            onChange={(e) => updateSelected({ 'stroke-width': Number(e.target.value) })}
          />
        </label>
      )}

      {/* How see-through an area's color is: 0% (only the border) to 100% (solid). 35% = the usual. */}
      {p.mode === 'polygon' && (
        <label>
          Fill opacity: {Math.round((p['fill-opacity'] ?? 0.35) * 100)}%
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={p['fill-opacity'] ?? 0.35}
            onChange={(e) => updateSelected({ 'fill-opacity': Number(e.target.value) })}
          />
        </label>
      )}

      {/* Military drawings (tactical graphics): what this line stands for */}
      {p.mode === 'linestring' && (
        <label>
          Line type
          <select
            value={p.tactical ?? ''}
            onChange={(e) =>
              updateSelected(
                e.target.value === ''
                  ? { tactical: '' }
                  : { tactical: e.target.value, arrow: false, ...(e.target.value === 'axis' && !p['axis-width'] ? { 'axis-width': 3 } : {}) },
              )
            }
          >
            {TACTICAL_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      )}

      {p.mode === 'linestring' && p.tactical === 'axis' && (
        <label>
          Arrow width: {p['axis-width'] ?? 3} km
          <input
            type="range"
            min={0.5}
            max={50}
            step={0.5}
            value={p['axis-width'] ?? 3}
            onChange={(e) => updateSelected({ 'axis-width': Number(e.target.value) })}
          />
        </label>
      )}

      {p.mode === 'linestring' && p.tactical === 'boundary' && (
        <label>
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

      {p.mode === 'linestring' && p.tactical === 'phase' && <p className="editor-note">The name is shown as "PL name" at both ends.</p>}

      {p.mode === 'linestring' && !p.tactical && (
        <label className="editor-check">
          <input type="checkbox" checked={p.arrow === true} onChange={(e) => updateSelected({ arrow: e.target.checked })} />
          Arrowhead at the end
        </label>
      )}

      {p.mode === 'point' && (
        <label>
          Type
          <select value={p.icon ?? 'explosion'} onChange={(e) => updateSelected({ icon: e.target.value })}>
            <option value="file">Picture</option>
            <option value="fighting">Fighting</option>
            <option value="explosion">Explosion</option>
            <option value="text">Text only</option>
          </select>
        </label>
      )}

      {/* "Picture": choose one of the saved icons, or upload one. Saved without a picture, the pin becomes an explosion. */}
      {p.mode === 'point' && p.icon === 'file' && (
        <div className="editor-field">
          <span className="editor-field-name">Picture</span>
          <IconPicker value={p.iconId ?? null} onChange={(iconId) => updateSelected({ iconId: iconId ?? '' })} />
        </div>
      )}
    </>
  )

  // The GIS tools (QGIS-like): pick, measure, edit, analyse, import / export
  const gisTools = drawRef.current && (
    <GisTools
      map={map}
      draw={drawRef.current}
      layerName={editing}
      color={colorRef.current}
      selectedId={selected?.id ?? null}
      bases={bases}
      events={events}
      onHelperMode={gisMode}
      onChanged={() => touched()}
      onKeep={(features) => keptRef.current.push(...features)}
    />
  )

  // What changed since the layer was opened: "+18 km² area, +2 shapes"
  const summary =
    changed && drawRef.current
      ? (() => {
          const now = [...fromDraw(drawRef.current.getSnapshot()), ...fromDraw(keptRef.current)]
          const nowKm2 = areaKm2(now)
          const shapeDiff = now.length - startRef.current.shapes
          return { km2: signedKm2(nowKm2 - startRef.current.km2), nowKm2: km2(nowKm2), shapes: shapeDiff === 0 ? 'Same' : `${shapeDiff > 0 ? '+' : '−'}${Math.abs(shapeDiff)}`, plural: Math.abs(shapeDiff) !== 1, now: now.length }
        })()
      : null

  // Pick a tool from the toolbar (the group's button then shows it)
  function pickTool(group: Group, next: Tool) {
    setGroupTool((g) => ({ ...g, [group]: next }))
    setMenu(null)
    chooseTool(next)
  }

  // A shape in the layer panel: select it and bring it into view
  function showShape(id: string | number) {
    const draw = drawRef.current
    const geometry = draw?.getSnapshotFeature(id)?.geometry
    if (!draw || !geometry) return
    if (toolRef.current !== 'select') chooseTool('select')
    if (selected && selected.id !== id) draw.deselectFeature(selected.id)
    justDrawnRef.current = true // no zoomToIfSmall: the map moves here
    draw.selectFeature(id)
    justDrawnRef.current = false
    const corners = cornersOf(geometry)
    const box = new maplibregl.LngLatBounds(corners[0], corners[0])
    corners.forEach((c) => box.extend(c))
    const wide = map.getContainer().clientWidth > 900
    map.fitBounds(box, { padding: { top: 90, bottom: 70, left: wide ? 400 : 40, right: wide ? 340 : 40 }, maxZoom: Math.max(map.getZoom(), geometry.type === 'Point' ? 10 : 6), duration: 600 })
  }

  // The full-screen layer editor (Frontlines → Edit on map), laid out like Google My Maps:
  // the layer panel top left, the toolbar top center, the save bar top right, the shape's card beside it.
  function renderLayerEditor() {
    const draw = drawRef.current
    const shapes = draw ? editableShapes(draw.getSnapshot()) : []
    const hint = selected ? SELECTED_HINT : tool === 'gis' ? 'Using a GIS tool.' : (TOOLS.find((t) => t.tool === tool)?.hint ?? '')
    const PALETTE = ['#c8102e', '#e8590c', '#a8730f', '#1f7a4f', '#1a5fb4', '#6b3fa0', '#1d2329', '#ffffff']
    return (
      <div className="mm" data-rev={rev}>
        {/* The layer panel */}
        <section className="mm-panel" aria-label="Layer">
          {panelTop}
          <div className="mm-layer">
            <span className="mm-swatch" style={{ background: colorRef.current }} aria-hidden="true" />
            <div className="mm-layer-name">
              <strong>{side?.name ?? 'No side'}</strong>
              <small>
                {countryName(country)} · {shapes.length} {shapes.length === 1 ? 'shape' : 'shapes'}
              </small>
            </div>
          </div>
          {message && <p className="mm-message">{message}</p>}
          <ul className="mm-shapes">
            {shapes.map((f) => {
              const props = f.properties as { mode?: string; name?: string; stroke?: string; fill?: string; icon?: string; arrow?: boolean; tactical?: string }
              const kind = shapeKind(props)
              const color = props.mode === 'point' ? (kind === 'explosion' ? '#e8590c' : colorRef.current) : (props.stroke ?? props.fill ?? colorRef.current)
              const feature = { type: 'Feature' as const, geometry: f.geometry, properties: {} }
              const size = props.mode === 'polygon' ? km2(turfArea(feature) / 1e6) : props.mode === 'linestring' ? `${turfLength(feature).toFixed(1).replace(/\.0$/, '')} km` : ''
              return (
                <li key={String(f.id)}>
                  <button type="button" className={selected?.id === f.id ? 'mm-shape on' : 'mm-shape'} onClick={() => showShape(f.id!)}>
                    <ToolIcon tool={kind} color={color} />
                    <span className="mm-shape-name" dir="auto">
                      {props.name || KIND_NAME[kind]}
                    </span>
                    <span className="mm-shape-size">{size}</span>
                  </button>
                </li>
              )
            })}
            {shapes.length === 0 && <li className="mm-empty">No shapes yet. Draw one with the tools at the top.</li>}
          </ul>
          {panelBottom}
        </section>

        {/* The toolbar */}
        <div className="mm-toolbar" role="toolbar" aria-label="Drawing tools">
          <button type="button" className="mm-tb" onClick={() => drawRef.current?.undo()} disabled={!history.undo} title="Undo (Ctrl+Z)" aria-label="Undo">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M9 14L4 9l5-5" />
              <path d="M4 9h11a5 5 0 010 10h-3" />
            </svg>
          </button>
          <button type="button" className="mm-tb" onClick={() => drawRef.current?.redo()} disabled={!history.redo} title="Redo (Ctrl+Y)" aria-label="Redo">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M15 14l5-5-5-5" />
              <path d="M20 9H9a5 5 0 000 10h3" />
            </svg>
          </button>
          <span className="mm-sep" aria-hidden="true" />
          {GROUPS.map((g) => {
            const current = groupTool[g.group]
            const label = TOOLS.find((t) => t.tool === current)!.label
            return (
              <div key={g.group} className="mm-group">
                <button type="button" className={g.tools.includes(tool) ? 'mm-tb on' : 'mm-tb'} onClick={() => pickTool(g.group, current)} title={label} aria-label={label} aria-pressed={g.tools.includes(tool)}>
                  <ToolIcon tool={current} />
                </button>
                {g.tools.length > 1 && (
                  <button type="button" className="mm-tb mm-more" onClick={() => setMenu(menu === g.group ? null : g.group)} aria-label={`More ${g.label.toLowerCase()}`} aria-expanded={menu === g.group}>
                    <svg width="8" height="8" viewBox="0 0 10 10" fill="currentColor" aria-hidden="true">
                      <path d="M1 3h8L5 8z" />
                    </svg>
                  </button>
                )}
                {menu === g.group && (
                  <div className="mm-menu" role="menu">
                    {g.tools.map((t) => (
                      <button key={t} type="button" role="menuitem" className={t === tool ? 'on' : ''} onClick={() => pickTool(g.group, t)}>
                        <ToolIcon tool={t} /> {TOOLS.find((x) => x.tool === t)!.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
          <span className="mm-sep" aria-hidden="true" />
          <button type="button" className={gisOpen || tool === 'gis' ? 'mm-tb mm-text on' : 'mm-tb mm-text'} onClick={() => setGisOpen(!gisOpen)} aria-expanded={gisOpen} aria-label="GIS tools">
            <ToolIcon tool="gis" /> <span className="mm-label">GIS tools</span>
          </button>
        </div>

        {/* The GIS tools, under the toolbar. Kept on the page when closed: a GIS tool may still be using the map. */}
        <div className="editor mm-gis" hidden={!gisOpen}>
          <div className="mm-card-head">
            <strong>GIS tools</strong>
            <button type="button" className="mm-ic" onClick={() => setGisOpen(false)} aria-label="Close the GIS tools">
              <ToolIcon tool="fighting" />
            </button>
          </div>
          {gisTools}
        </div>

        {/* The save bar */}
        <div className="mm-save">
          {changed && (
            <span className="mm-dirty">
              <span aria-hidden="true">●</span> Not saved
            </span>
          )}
          {summary && (
            <span className="mm-summary" aria-live="polite">
              {summary.km2} · {summary.shapes === 'Same' ? 'same shapes' : `${summary.shapes} ${summary.plural ? 'shapes' : 'shape'}`}
            </span>
          )}
          <label className="mm-date">
            Date
            <input type="date" value={date} max={todayText()} onChange={(e) => setPickedDate(e.target.value || null)} />
          </label>
          <div className="mm-group">
            <button type="button" className={note.trim() ? 'mm-btn has-note' : 'mm-btn'} onClick={() => setNoteOpen(!noteOpen)} aria-expanded={noteOpen}>
              What changed{note.trim() ? ' ✓' : '…'}
            </button>
            {noteOpen && (
              <div className="mm-note">
                <label>
                  What changed <small>(optional, for the team)</small>
                  <textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Advance west of the town after the 25 Dec reports." dir="auto" autoFocus />
                </label>
                <button type="button" className="btn btn-small" onClick={() => setNoteOpen(false)}>
                  Done
                </button>
              </div>
            )}
          </div>
          <button type="button" className="btn btn-small" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
          {error && <p className="error mm-error">{error}</p>}
        </div>

        {/* The selected shape's card, beside it on the map */}
        {selected && p && cardPos?.id === selected.id && (
          <div className="editor mm-card" style={{ left: cardPos.x, top: cardPos.y, maxHeight: cardPos.maxH }} role="dialog" aria-label="Shape">
            <div className="mm-card-head">
              <input className="mm-card-name" value={p.name ?? ''} onChange={(e) => updateSelected({ name: e.target.value })} placeholder={p.icon === 'text' ? 'Text' : `${KIND_NAME[shapeKind(p)]} name`} aria-label={p.icon === 'text' ? 'Text' : 'Name'} dir="auto" />
              <button type="button" className="mm-ic" onClick={() => drawRef.current?.deselectFeature(selected.id)} aria-label="Close">
                <ToolIcon tool="fighting" />
              </button>
            </div>
            <textarea rows={2} value={p.description ?? ''} onChange={(e) => updateSelected({ description: e.target.value })} placeholder="Description" aria-label="Description" dir="auto" />
            {styleOpen && (
              <div className="mm-style">
                {p.mode !== 'point' && (
                  <div className="mm-palette" role="group" aria-label="Colors">
                    {PALETTE.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={(p.stroke ?? p.fill) === c ? 'mm-sw on' : 'mm-sw'}
                        style={{ background: c }}
                        aria-label={c}
                        onClick={() => updateSelected(p.mode === 'polygon' ? { fill: c, stroke: c } : { stroke: c })}
                      />
                    ))}
                  </div>
                )}
                {styleFields}
              </div>
            )}
            <div className="mm-card-foot">
              <button type="button" className={styleOpen ? 'mm-ic on' : 'mm-ic'} onClick={() => setStyleOpen(!styleOpen)} title="Style" aria-label="Style" aria-expanded={styleOpen}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M5 11l7-7 7 7-7 7z" />
                  <path d="M19 15c1 1.5 1.5 2.5 1.5 3a1.5 1.5 0 01-3 0c0-.5.5-1.5 1.5-3z" />
                </svg>
              </button>
              <span style={{ flex: 1 }} />
              <button type="button" className="mm-ic" onClick={deleteSelected} title="Delete shape" aria-label="Delete shape">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
                </svg>
              </button>
            </div>
          </div>
        )}

        {/* How to use the tool, at the bottom (Finish / Cancel while drawing) */}
        <div className="mm-hint" aria-live="polite">
          <span>{hint}</span>
          {drawing && (
            <>
              <button type="button" onClick={() => finishDrawing(map)}>
                Finish
              </button>
              <button type="button" onClick={() => cancelDrawing(map)}>
                Cancel
              </button>
            </>
          )}
        </div>
      </div>
    )
  }

  if (startLayer) return renderLayerEditor()

  return (
    <div className="map-panel editor">
      <div className="editor-title">
        Editing: {editing} ({side?.name} · {country})
      </div>

      <div className="editor-tools">
        {TOOLS.map((t) => (
          <button key={t.tool} className={tool === t.tool ? 'tool active' : 'tool'} onClick={() => chooseTool(t.tool)}>
            {t.label}
          </button>
        ))}
      </div>
      {/* Undo / redo (also Ctrl+Z / Ctrl+Y on the map) */}
      <div className="editor-actions">
        <button className="btn btn-small btn-ghost" onClick={() => drawRef.current?.undo()} disabled={!history.undo} title="Ctrl+Z">
          ↶ Undo
        </button>
        <button className="btn btn-small btn-ghost" onClick={() => drawRef.current?.redo()} disabled={!history.redo} title="Ctrl+Y">
          ↷ Redo
        </button>
      </div>

      <p className="editor-note">{selected ? SELECTED_HINT : (TOOLS.find((t) => t.tool === tool)?.hint ?? 'Using a GIS tool (below).')}</p>
      {message && <p className="editor-note">{message}</p>}

      {/* While an area / line is being drawn */}
      {drawing && (
        <div className="editor-actions">
          <button className="btn btn-small" onClick={() => finishDrawing(map)}>
            Finish
          </button>
          <button className="btn btn-small btn-ghost" onClick={() => cancelDrawing(map)}>
            Cancel
          </button>
        </div>
      )}

      {/* The selected shape */}
      {selected && p && (
        <div className="editor-section">
          <label>
            {p.icon === 'text' ? 'Text' : 'Name'}
            <input value={p.name ?? ''} onChange={(e) => updateSelected({ name: e.target.value })} />
          </label>

          {styleFields}

          <label>
            Description
            <textarea rows={2} value={p.description ?? ''} onChange={(e) => updateSelected({ description: e.target.value })} />
          </label>

          <button className="btn btn-small btn-danger" onClick={deleteSelected}>
            Delete shape
          </button>
        </div>
      )}

      {/* GIS tools (QGIS-like): pick, measure, edit, analyse, import / export */}
      {drawRef.current && (
        <div className="editor-section">
          <div className="editor-field-name">GIS tools</div>
          {gisTools}
        </div>
      )}

      {/* Save: what changed since the layer was opened, the date it shows, and an optional note */}
      <div className="editor-section editor-save">
        {summary && (
          <div className="editor-summary" aria-live="polite">
            <span>
              <strong>{summary.km2}</strong> area ({summary.nowKm2} now)
            </span>
            <span>
              <strong>{summary.shapes}</strong> {summary.plural ? 'shapes' : 'shape'} ({summary.now} now)
            </span>
          </div>
        )}
        <label>
          Date this map shows
          <input type="date" value={date} max={todayText()} onChange={(e) => setPickedDate(e.target.value || null)} />
        </label>
        <label>
          <span>
            What changed <span className="editor-note" style={{ display: 'inline' }}>(optional, for the team)</span>
          </span>
          <textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Advance west of the town after the 25 Dec reports." dir="auto" />
        </label>
        {error && <p className="error">{error}</p>}
        <div className="editor-actions">
          <button className="btn btn-small" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
          <button className="btn btn-small btn-ghost" onClick={cancel} disabled={busy}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}