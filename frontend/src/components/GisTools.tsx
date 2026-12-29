import { useEffect, useRef, useState } from 'react'
import type * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource, MapMouseEvent } from 'maplibre-gl'
import type { GeoJSONStoreFeatures, TerraDraw } from 'terra-draw'
import { fromDraw, setSnapping, toDrawFeatures } from '../map/drawTools'
import * as gis from '../map/gis'
import type { AnyFeature } from '../map/gis'

// The GIS tools of the map editor (like QGIS): pick several shapes, edit them, measure, analyse, import / export.
// They work on the layer open in the editor. Results are added to the layer like drawn shapes: Undo removes them,
// and nothing reaches visitors before Save.

type Id = string | number
type HelperMode = 'select-box' | 'measure-area' | 'split-line'

interface Props {
  map: maplibregl.Map
  draw: TerraDraw
  layerName: string
  color: string // the side's color: the look of new areas (buffers, hulls…)
  selectedId: Id | null // the shape selected with the Select tool
  bases: [number, number][] // for "Count points in area"
  events: [number, number][]
  onHelperMode: (mode: HelperMode | 'static' | null) => void // the editor switches its tool off while a GIS tool uses the map
  onChanged: () => void
  onKeep: (features: GeoJSONStoreFeatures[]) => void // results the editor can't edit (areas with holes): saved as they are
}

const SOURCE = 'gis-picked'
const LAYERS = ['gis-picked-fill', 'gis-picked-line', 'gis-picked-point']

// Rounds every coordinate to 7 decimals
const round = (c: unknown): unknown => (typeof c === 'number' ? Math.round(c * 1e7) / 1e7 : Array.isArray(c) ? c.map(round) : c)
function rounded(f: AnyFeature): AnyFeature {
  const g = f.geometry as AnyFeature['geometry'] & { coordinates: unknown }
  return { ...f, geometry: { ...g, coordinates: round(g.coordinates) } as AnyFeature['geometry'] }
}

// Only real shapes (not Terra Draw's corner handles or helper shapes)
const REAL_MODES = ['polygon', 'linestring', 'point']
const HELPER_KEYS = ['midPoint', 'selectionPoint', 'coordinatePoint', 'closingPoint', 'snappingPoint', 'currentlyDrawing']
const isReal = (f: GeoJSONStoreFeatures) => REAL_MODES.includes(f.properties.mode as string) && !HELPER_KEYS.some((k) => f.properties[k])

export default function GisTools({ map, draw, layerName, color, selectedId, bases, events, onHelperMode, onChanged, onKeep }: Props) {
  const [picked, setPicked] = useState<Id[]>([])
  const [picking, setPicking] = useState(false) // click on the map = pick / unpick a shape
  const [helper, setHelper] = useState<HelperMode | null>(null)
  const [snap, setSnap] = useState(false)
  const [degrees, setDegrees] = useState('15')
  const [factor, setFactor] = useState('1.5')
  const [tolerance, setTolerance] = useState('100')
  const [bufferKm, setBufferKm] = useState('10')
  const [measured, setMeasured] = useState<gis.Measure | null>(null) // the last "Measure an area"
  const [counts, setCounts] = useState<{ name: string; bases: number; events: number }[] | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [, setVersion] = useState(0) // re-read the shapes' sizes after they change
  const fileRef = useRef<HTMLInputElement>(null)
  const pickedRef = useRef<Id[]>([])
  const helperRef = useRef<HelperMode | null>(null) // read by the picking effect's cleanup
  useEffect(() => {
    pickedRef.current = picked
    helperRef.current = helper
  })

  // ---------- The yellow outline of the picked shapes ----------

  useEffect(() => {
    map.addSource(SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
    map.addLayer({ id: LAYERS[0], type: 'fill', source: SOURCE, filter: ['==', '$type', 'Polygon'], paint: { 'fill-color': '#ffd400', 'fill-opacity': 0.15 } })
    map.addLayer({ id: LAYERS[1], type: 'line', source: SOURCE, filter: ['!=', '$type', 'Point'], paint: { 'line-color': '#ffd400', 'line-width': 3, 'line-dasharray': [2, 1] } })
    map.addLayer({ id: LAYERS[2], type: 'circle', source: SOURCE, filter: ['==', '$type', 'Point'], paint: { 'circle-radius': 9, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#ffd400', 'circle-stroke-width': 3 } })
    return () => {
      for (const id of LAYERS) if (map.getLayer(id)) map.removeLayer(id)
      if (map.getSource(SOURCE)) map.removeSource(SOURCE)
    }
  }, [map])

  // Redraw the outline, and forget picked shapes that were deleted (or undone)
  useEffect(() => {
    function refresh() {
      const alive = pickedRef.current.filter((id) => draw.getSnapshotFeature(id))
      if (alive.length !== pickedRef.current.length) setPicked(alive)
      const features = alive.map((id) => draw.getSnapshotFeature(id)!).map((f) => ({ type: 'Feature' as const, geometry: f.geometry, properties: {} }))
      ;(map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features })
      setVersion((v) => v + 1)
    }
    refresh()
    draw.on('finish', refresh)
    draw.on('history', refresh)
    return () => {
      draw.off('finish', refresh)
      draw.off('history', refresh)
    }
  }, [draw, map, picked])

  // ---------- Picking with clicks ----------

  useEffect(() => {
    if (!picking) return
    onHelperMode('static') // Terra Draw ignores clicks: they are ours
    map.getCanvas().style.cursor = 'pointer'
    const onClick = (e: MapMouseEvent) => {
      const hit = draw.getFeaturesAtLngLat(e.lngLat, { pointerDistance: 10 }).filter(isReal)
      if (hit.length === 0) return
      const id = hit[hit.length - 1].id as Id // the one drawn last is on top
      setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]))
    }
    map.on('click', onClick)
    return () => {
      map.off('click', onClick)
      map.getCanvas().style.cursor = ''
      // Back to the editor's tool, unless a helper tool (box, measure, split) took over the map
      if (!helperRef.current) onHelperMode(null)
    }
  }, [picking, draw, map])

  // Esc stops picking / the helper tool
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setPicking(false)
      if (helper) stopHelper()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ---------- Helper shapes: box select, measure, split ----------

  function startHelper(mode: HelperMode) {
    setPicking(false)
    setError('')
    setMessage(
      mode === 'select-box'
        ? 'Click one corner of the box, then the opposite corner.'
        : mode === 'measure-area'
          ? 'Click the corners of the area. Double-click to finish.'
          : 'Draw a line across the whole area. Double-click to finish.',
    )
    helperRef.current = mode
    setHelper(mode)
    onHelperMode(mode)
  }

  function stopHelper() {
    helperRef.current = null
    setHelper(null)
    onHelperMode(null)
  }

  useEffect(() => {
    if (!helper) return
    const target = splitTargetRef.current
    const onFinish = (id: Id) => {
      const f = draw.getSnapshotFeature(id)
      if (!f || f.properties.mode !== helper) return
      const shape = { type: 'Feature', geometry: f.geometry, properties: {} } as AnyFeature
      draw.removeFeatures([id]) // helper shapes are never kept
      try {
        if (helper === 'select-box') {
          const box = gis.asPolygon(shape)!
          const ids = realFeatures().filter((x) => gis.touches(x.feature, box)).map((x) => x.id)
          setPicked((list) => [...new Set([...list, ...ids])])
          setMessage(`${ids.length} shape(s) picked.`)
        } else if (helper === 'measure-area') {
          setMeasured(gis.measure(shape))
          setMessage('')
        } else if (helper === 'split-line' && target !== null) {
          const poly = featureOf(target)
          if (!poly) throw new Error('The area to split is gone')
          const parts = gis.splitPolygon(poly, shape)
          remember()
          replace([target], parts)
          setMessage(`Split into ${parts.length} areas.`)
        }
      } catch (err) {
        setError((err as Error).message)
        setMessage('')
      }
      stopHelper()
    }
    draw.on('finish', onFinish)
    return () => draw.off('finish', onFinish)
  }, [helper, draw])

  const splitTargetRef = useRef<Id | null>(null)
  const warningRef = useRef('') // set by add() when the editor refuses some results
  // The layer before each GIS tool, so "Undo last tool" puts it back in one click
  // (one tool removes and adds shapes: the editor's own Undo would need a click for each)
  const [undoStack, setUndoStack] = useState<GeoJSONStoreFeatures[][]>([])
  function remember() {
    const before = draw.getSnapshot().filter(isReal)
    setUndoStack((stack) => [...stack.slice(-19), before])
  }
  function undoLast() {
    const before = undoStack[undoStack.length - 1]
    if (!before) return
    draw.removeFeatures(draw.getSnapshot().filter(isReal).map((f) => f.id as Id))
    draw.addFeatures(before)
    setUndoStack((stack) => stack.slice(0, -1))
    setPicked([])
    setMessage('The layer is back as it was before the last tool.')
    setError('')
    onChanged()
  }

  // ---------- Reading and changing shapes ----------

  function featureOf(id: Id): AnyFeature | null {
    const f = draw.getSnapshotFeature(id)
    return f ? (fromDraw([f])[0] as AnyFeature) : null
  }

  function realFeatures(): { id: Id; feature: AnyFeature }[] {
    return draw
      .getSnapshot()
      .filter(isReal)
      .map((f) => ({ id: f.id as Id, feature: fromDraw([f])[0] as AnyFeature }))
  }

  // What the tools work on: the picked shapes, or else the selected one
  const targetIds: Id[] = picked.length > 0 ? picked : selectedId !== null ? [selectedId] : []
  const targets = targetIds.map((id) => featureOf(id)).filter((f): f is AnyFeature => f !== null)

  // Puts new shapes in the layer (Multi shapes split). Returns the new ids. Areas with holes can't be edited: kept aside.
  // Coordinates are rounded to 7 decimals (about 1 cm): the editor refuses more precise ones.
  function add(features: AnyFeature[]): Id[] {
    const drawFeatures = toDrawFeatures(features.map(rounded), () => draw.getFeatureId())
    const results = draw.addFeatures(drawFeatures)
    const rejected = drawFeatures.filter((_, i) => !results[i].valid)
    if (rejected.length > 0) {
      onKeep(rejected)
      warningRef.current = `${rejected.length} result(s) have holes or crossings: they will be saved, but can't be edited or seen in the editor.`
    }
    onChanged()
    return drawFeatures.filter((_, i) => results[i].valid).map((f) => f.id as Id)
  }

  // Replaces shapes by new ones (merge, difference, rotate…)
  function replace(oldIds: Id[], features: AnyFeature[]): Id[] {
    for (const id of oldIds) {
      try {
        draw.deselectFeature(id)
      } catch {
        /* not selected */
      }
    }
    draw.removeFeatures(oldIds.filter((id) => draw.getSnapshotFeature(id)))
    const ids = add(features)
    setPicked(ids.length > 1 ? ids : [])
    return ids
  }

  // Runs a tool; any error becomes a message for the admin
  function run(action: () => string | void) {
    setError('')
    setMessage('')
    setCounts(null)
    warningRef.current = ''
    remember()
    try {
      const text = action()
      setMessage([text, warningRef.current].filter(Boolean).join(' '))
    } catch (err) {
      setUndoStack((stack) => stack.slice(0, -1)) // nothing changed
      setError((err as Error).message)
    }
  }

  const needTargets = () => {
    if (targets.length === 0) throw new Error('Pick shapes first (or select one with the Select tool)')
  }

  // New areas made by the tools take the side's color
  const styled = (list: AnyFeature[]) =>
    list.map((f) => ({ ...f, properties: { fill: color, stroke: color, 'fill-opacity': 0.25, 'stroke-width': 1.5, ...f.properties } }))

  // ---------- Import / export ----------

  async function importFile(file: File) {
    setError('')
    setMessage('')
    warningRef.current = ''
    try {
      const features = (await gis.readFile(file)).map((f) => ({
        ...f,
        // Areas and lines without a color take the side's color; points become text pins
        properties: f.geometry.type === 'Point' ? { icon: 'text', ...f.properties } : { fill: color, stroke: color, ...f.properties },
      }))
      if (features.length === 0) throw new Error('No shapes found in this file')
      remember()
      const ids = add(features)
      setPicked(ids)
      setMessage(`Imported ${ids.length} shape(s) from ${file.name}. They are picked: check them, then Save. ${warningRef.current}`.trim())
    } catch (err) {
      setError(`Could not read ${file.name}: ${(err as Error).message}`)
    }
  }

  function exportAs(kind: 'geojson' | 'kml' | 'csv') {
    const features = (picked.length > 0 ? targets : realFeatures().map((x) => x.feature)) as AnyFeature[]
    if (features.length === 0) return setError('Nothing to export')
    const base = layerName.replace(/[^\p{L}\p{N}_-]+/gu, '_')
    if (kind === 'geojson') gis.download(gis.toGeoJson(features), `${base}.geojson`, 'application/geo+json')
    if (kind === 'kml') gis.download(gis.toKml(features, layerName), `${base}.kml`, 'application/vnd.google-earth.kml+xml')
    if (kind === 'csv') gis.download(gis.toCsv(features), `${base}.csv`, 'text/csv;charset=utf-8')
  }

  // ---------- Measures of the targets ----------

  const one = targets.length === 1 ? gis.measure(targets[0]) : null
  const total = targets.length > 1 ? gis.measureAll(targets) : null
  const polygonsPicked = targets.filter((f) => f.geometry.type === 'Polygon').length

  return (
    <div className="gis-tools">
      {/* 1. Picking */}
      <details className="gis-group" open>
        <summary>Pick shapes {picked.length > 0 && <span className="gis-count">{picked.length}</span>}</summary>
        <div className="gis-row">
          <button className={picking ? 'tool active' : 'tool'} onClick={() => setPicking((v) => !v)} title="Click shapes on the map to pick or unpick them">
            Click
          </button>
          <button className={helper === 'select-box' ? 'tool active' : 'tool'} onClick={() => startHelper('select-box')} title="Draw a box: every shape it touches is picked">
            Box
          </button>
          <button className="tool" onClick={() => setPicked(realFeatures().map((x) => x.id))}>
            All
          </button>
          <button className="tool" onClick={() => setPicked([])} disabled={picked.length === 0}>
            Clear
          </button>
        </div>
        <p className="editor-note">
          {picking ? 'Click shapes to pick them. Esc stops.' : picked.length > 0 ? `${picked.length} picked (yellow).` : 'Tools use the picked shapes, or the selected one.'}
        </p>
      </details>

      {/* 2. Measuring */}
      <details className="gis-group">
        <summary>Measure &amp; info</summary>
        {one && (
          <dl className="gis-measure">
            {one.areaKm2 !== undefined && (
              <>
                <dt>Area</dt>
                <dd>{gis.formatKm2(one.areaKm2)}</dd>
                <dt>Perimeter</dt>
                <dd>{gis.formatKm(one.perimeterKm!)}</dd>
              </>
            )}
            {one.lengthKm !== undefined && (
              <>
                <dt>Length</dt>
                <dd>{gis.formatKm(one.lengthKm)}</dd>
                <dt>Bearing</dt>
                <dd>{Math.round(one.bearing!)}°</dd>
              </>
            )}
            <dt>Corners</dt>
            <dd>{one.vertices}</dd>
            <dt>Center</dt>
            <dd>
              <button className="link-button" title="Copy" onClick={() => navigator.clipboard?.writeText(`${one.center[1].toFixed(6)}, ${one.center[0].toFixed(6)}`)}>
                {one.center[1].toFixed(5)}, {one.center[0].toFixed(5)}
              </button>
            </dd>
          </dl>
        )}
        {total && (
          <dl className="gis-measure">
            <dt>Shapes</dt>
            <dd>{total.count}</dd>
            <dt>Total area</dt>
            <dd>{gis.formatKm2(total.areaKm2)}</dd>
            <dt>Total length</dt>
            <dd>{gis.formatKm(total.lengthKm)}</dd>
          </dl>
        )}
        {!one && !total && <p className="editor-note">Select or pick a shape to see its size.</p>}
        <div className="gis-row">
          <button className={helper === 'measure-area' ? 'tool active' : 'tool'} onClick={() => startHelper('measure-area')}>
            Measure an area
          </button>
        </div>
        {measured && (
          <p className="editor-note">
            Measured: {gis.formatKm2(measured.areaKm2!)}, perimeter {gis.formatKm(measured.perimeterKm!)}
          </p>
        )}
        <p className="editor-note">Distances: the ruler button under the zoom buttons.</p>
      </details>

      {/* 3. Editing */}
      <details className="gis-group">
        <summary>Edit shapes</summary>
        <label className="editor-check">
          <input
            type="checkbox"
            checked={snap}
            onChange={(e) => {
              setSnap(e.target.checked)
              setSnapping(draw, e.target.checked)
            }}
          />
          Snapping (new corners stick to other shapes)
        </label>
        <div className="gis-row">
          <input className="gis-num" type="number" value={degrees} onChange={(e) => setDegrees(e.target.value)} title="Degrees, clockwise" />
          <span className="gis-unit">°</span>
          <button
            className="tool"
            onClick={() =>
              run(() => {
                needTargets()
                replace(targetIds, targets.map((f) => gis.rotate(f, Number(degrees))))
                return `Rotated ${targets.length} shape(s) by ${degrees}°.`
              })
            }
          >
            Rotate
          </button>
        </div>
        <div className="gis-row">
          <input className="gis-num" type="number" step="0.1" min="0.1" value={factor} onChange={(e) => setFactor(e.target.value)} title="2 = twice as big, 0.5 = half" />
          <span className="gis-unit">×</span>
          <button
            className="tool"
            onClick={() =>
              run(() => {
                needTargets()
                replace(targetIds, targets.map((f) => gis.scale(f, Number(factor))))
                return `Scaled ${targets.length} shape(s) by ${factor}.`
              })
            }
          >
            Scale
          </button>
        </div>
        <div className="gis-row">
          <input className="gis-num" type="number" min="1" value={tolerance} onChange={(e) => setTolerance(e.target.value)} title="Tolerance in meters" />
          <span className="gis-unit">m</span>
          <button
            className="tool"
            onClick={() =>
              run(() => {
                needTargets()
                const before = targets.reduce((n, f) => n + gis.measure(f).vertices, 0)
                const simple = targets.map((f) => gis.simplify(f, Number(tolerance)))
                const after = simple.reduce((n, f) => n + gis.measure(f).vertices, 0)
                replace(targetIds, simple)
                return `Simplified: ${before} → ${after} corners.`
              })
            }
          >
            Simplify
          </button>
        </div>
        <div className="gis-row">
          <button
            className="tool"
            onClick={() =>
              run(() => {
                needTargets()
                const ids = add(targets.map(gis.duplicate))
                setPicked(ids)
                return `Copied ${ids.length} shape(s), a little to the east. Drag them where they go.`
              })
            }
          >
            Duplicate
          </button>
          <button
            className="tool"
            title="Remove repeated corners and untangle areas that cross themselves"
            onClick={() =>
              run(() => {
                needTargets()
                const fixed = targets.flatMap(gis.fix)
                replace(targetIds, fixed)
                return `Fixed ${targets.length} shape(s) → ${fixed.length}.`
              })
            }
          >
            Fix geometry
          </button>
        </div>
        <div className="gis-row">
          <button
            className="tool"
            title="Pick 2 or more areas: they become one"
            onClick={() =>
              run(() => {
                const merged = gis.unionAll(targets)
                replace(targetIds.filter((id) => featureOf(id)?.geometry.type === 'Polygon'), merged) // lines and pins stay
                return `Merged ${polygonsPicked} areas into ${merged.length}.`
              })
            }
          >
            Merge
          </button>
          <button
            className={helper === 'split-line' ? 'tool active' : 'tool'}
            title="Select one area, then draw a line across it"
            onClick={() => {
              // Nothing changes yet (the line comes next), so not through run(): no undo step here
              const polys = targetIds.filter((id) => featureOf(id)?.geometry.type === 'Polygon')
              if (polys.length !== 1) return setError('Select (or pick) exactly one area to split')
              splitTargetRef.current = polys[0]
              startHelper('split-line')
            }}
          >
            Split area
          </button>
        </div>
      </details>

      {/* 4. Analysis */}
      <details className="gis-group">
        <summary>Analysis</summary>
        <div className="gis-row">
          <input className="gis-num" type="number" min="0.1" step="0.5" value={bufferKm} onChange={(e) => setBufferKm(e.target.value)} title="Distance in km" />
          <span className="gis-unit">km</span>
          <button
            className="tool"
            title="An area around each shape (a point → circle, a line → corridor)"
            onClick={() =>
              run(() => {
                needTargets()
                const ids = add(styled(gis.bufferAll(targets, Number(bufferKm))))
                return `Added ${ids.length} buffer area(s) of ${bufferKm} km.`
              })
            }
          >
            Buffer
          </button>
        </div>
        <div className="gis-row">
          <button
            className="tool"
            title="Pick 2+ areas: a new area where they all overlap"
            onClick={() =>
              run(() => {
                const ids = add(gis.intersectAll(targets))
                return `Added the overlap (${ids.length} area(s)).`
              })
            }
          >
            Intersection
          </button>
          <button
            className="tool"
            title="Pick 2+ areas: the first one minus the others"
            onClick={() =>
              run(() => {
                const result = gis.differenceFirst(targets)
                replace([targetIds.find((id) => featureOf(id)?.geometry.type === 'Polygon')!], result)
                return 'Cut the other areas out of the first one.'
              })
            }
          >
            Difference
          </button>
          <button
            className="tool"
            title="Pick areas, the last one is the knife: the others are cut to it"
            onClick={() =>
              run(() => {
                const polys = targetIds.filter((id) => featureOf(id)?.geometry.type === 'Polygon')
                const result = gis.clipToLast(targets)
                replace(polys.slice(0, -1), result)
                return `Clipped ${polys.length - 1} area(s) to the last one picked.`
              })
            }
          >
            Clip
          </button>
        </div>
        <div className="gis-row">
          <button
            className="tool"
            title="Areas of the same color melt into one (the whole layer, or the picked shapes)"
            onClick={() =>
              run(() => {
                const pool = picked.length > 0 ? picked.map((id) => ({ id, feature: featureOf(id)! })) : realFeatures()
                const { result, used } = gis.dissolveByColor(pool.map((x) => x.feature))
                if (used.length === 0) throw new Error('No two areas have the same color')
                const usedIds = pool.filter((x) => used.includes(x.feature)).map((x) => x.id)
                replace(usedIds, result)
                return `Dissolved ${used.length} areas into ${result.length}.`
              })
            }
          >
            Dissolve
          </button>
          <button
            className="tool"
            title="The smallest area around the picked shapes"
            onClick={() =>
              run(() => {
                add(styled(gis.hullAll(targets)))
                return 'Added the convex hull.'
              })
            }
          >
            Convex hull
          </button>
          <button
            className="tool"
            title="A text pin in the middle of each shape"
            onClick={() =>
              run(() => {
                needTargets()
                const ids = add(gis.centroidsOf(targets))
                return `Added ${ids.length} center point(s).`
              })
            }
          >
            Centroid
          </button>
        </div>
        <div className="gis-row">
          <button
            className="tool"
            title="How many bases and events are inside each picked area"
            onClick={() =>
              run(() => {
                const areas = targets.filter((f) => f.geometry.type === 'Polygon')
                if (areas.length === 0) throw new Error('Pick or select one or more areas')
                const b = gis.countInside(areas, bases)
                const e = gis.countInside(areas, events)
                setCounts(b.map((r, i) => ({ name: r.name, bases: r.count, events: e[i].count })))
              })
            }
          >
            Count bases &amp; events inside
          </button>
        </div>
        {counts && (
          <table className="gis-counts">
            <thead>
              <tr>
                <th>Area</th>
                <th>Bases</th>
                <th>Events</th>
              </tr>
            </thead>
            <tbody>
              {counts.map((c, i) => (
                <tr key={i}>
                  <td dir="auto">{c.name}</td>
                  <td>{c.bases}</td>
                  <td>{c.events}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </details>

      {/* 5. Import / export */}
      <details className="gis-group">
        <summary>Import / export</summary>
        <div className="gis-row">
          <button className="tool" onClick={() => fileRef.current?.click()} title="GeoJSON, KML, or CSV with lat / lng columns">
            Import file…
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".geojson,.json,.kml,.csv,.txt"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) importFile(file)
            }}
          />
        </div>
        <p className="editor-note">Adds the file's shapes to this layer: GeoJSON, KML, or CSV with lat / lng columns. (KMZ: the Import map tab of the admin.)</p>
        <div className="gis-row">
          <span className="gis-unit">Export {picked.length > 0 ? 'picked' : 'layer'}:</span>
          <button className="tool" onClick={() => exportAs('geojson')}>
            GeoJSON
          </button>
          <button className="tool" onClick={() => exportAs('kml')}>
            KML
          </button>
          <button className="tool" onClick={() => exportAs('csv')}>
            CSV
          </button>
        </div>
      </details>

      {undoStack.length > 0 && (
        <button className="btn btn-small btn-ghost" onClick={undoLast} title="Puts the layer back as it was before the last GIS tool">
          ↶ Undo last tool
        </button>
      )}
      {message && <p className="editor-note gis-message">{message}</p>}
      {error && <p className="error">{error}</p>}
      {helper && (
        <button className="btn btn-small btn-ghost" onClick={stopHelper}>
          Stop ({helper === 'select-box' ? 'box' : helper === 'measure-area' ? 'measuring' : 'split'})
        </button>
      )}
    </div>
  )
}
