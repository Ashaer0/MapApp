import { useEffect, useMemo, useRef, useState } from 'react'
import type { Feature } from 'geojson'
import {
  deleteLayerVersion,
  fetchAllLayers,
  fetchUploadFolders,
  fetchLayerVersion,
  fetchLayerVersions,
  importLayer,
  markLayerChecked,
  restoreLayerVersion,
  setLayerHidden,
} from '../api/admin'
import { fetchSides } from '../api/sides'
import { fetchCountries } from '../api/countries'
import { getErrorMessage, isUnauthorized } from '../api/client'
import SidePicker from './SidePicker'
import CompareMap from './admin/CompareMap'
import LayerEditor from './admin/LayerEditor'
import { changeBetween, km2, signedKm2, thumbnail } from './admin/layerShapes'
import type { LayerVersion, Side, UploadFolder } from '../types'
import { noSide } from '../types/layers'

interface Props {
  onLoggedOut: () => void
}

// A folder of the chosen file in the upload window: saved as its own layer when "on"
interface FolderRow extends UploadFolder {
  on: boolean
  layerName: string
}

// "3 areas · 1 line"
function shapeCount(f: { areas: number; lines: number; icons: number }): string {
  const part = (n: number, one: string) => (n === 0 ? '' : `${n} ${one}${n === 1 ? '' : 's'}`)
  return [part(f.areas, 'area'), part(f.lines, 'line'), part(f.icons, 'icon')].filter(Boolean).join(' · ')
}

// Today's local date as "2026-10-28" (the en-CA format is year-month-day). Asked each time, never kept:
// a page left open past midnight must not save with yesterday's date.
function todayText(): string {
  return new Date().toLocaleDateString('en-CA')
}

// "2026-11-21" → "21 Nov 2026"; short = "21 Nov"
function showDate(d: string, short = false): string {
  return new Date(d.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-GB', short ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' })
}

const DAY = 24 * 60 * 60 * 1000
const STALE_DAYS = 7 // a shown layer that has not changed for this long gets a "still right?" warning

const SOURCE_LABEL: Record<string, string> = { drawn: 'drawn on the map', upload: 'KML / KMZ upload', restore: 'old version put back' }

// One layer ("Taiz front"): all its saved versions, the newest first. The newest is the one on the map.
interface Layer {
  name: string
  side_id: number | null // null = no side
  side_name: string | null
  side_color: string
  country_code: string
  hidden: boolean
  versions: LayerVersion[]
}

// The Frontlines screen:
//   * country buttons, then one card per layer: a small drawing, how it changed, Edit on map, Versions
//   * a warning for shown layers that have not changed for a week ("still right?")
//   * the Versions panel: compare two versions on a map, put an old one back, delete one
//   * Upload KML / KMZ (a new layer or a new version) and + New layer (opens the editor) in small windows
//   * Edit on map: the full-screen layer editor
export default function LayerImport({ onLoggedOut }: Props) {
  const [versions, setVersions] = useState<LayerVersion[]>([])
  const [shapes, setShapes] = useState<Record<string, Feature[]>>({}) // the current shapes of each layer, by name
  const [sides, setSides] = useState<Side[]>([])
  const [countryNames, setCountryNames] = useState<Record<string, string>>({}) // 'YE' → 'Yemen'
  const [loaded, setLoaded] = useState(false)

  // Where the admin is
  const [openCountry, setOpenCountry] = useState('') // '' = not chosen yet: the country changed last
  const [search, setSearch] = useState('')
  const [panel, setPanel] = useState<string | null>(null) // the layer whose Versions panel is open
  const [menu, setMenu] = useState<string | null>(null) // the layer whose ⋯ menu is open
  const [editor, setEditor] = useState<{ name: string; side: Side; isNew: boolean } | null>(null)

  // The upload window. null = closed; '' = a new layer; a name = a new version of that layer
  const [upload, setUpload] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [country, setCountry] = useState('')
  const [sideId, setSideId] = useState<number | null>(null)
  const [name, setName] = useState('')
  const [pickedDate, setPickedDate] = useState<string | null>(null) // null = today (the admin picked no other day)
  const date = pickedDate ?? todayText()
  const [note, setNote] = useState('')
  // The chosen file's folders, one layer each. null = not read yet, or the file has no folders (one layer, named below)
  const [folders, setFolders] = useState<FolderRow[] | null>(null)
  const [readingFile, setReadingFile] = useState(false)
  const chosenFile = useRef<File | null>(null) // the latest file: an older file's folders arriving late are ignored
  const [creating, setCreating] = useState(false) // the + New layer window

  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [now] = useState(() => Date.now())

  function handleError(err: unknown) {
    if (isUnauthorized(err)) onLoggedOut()
    else setError(getErrorMessage(err))
  }

  async function load() {
    try {
      const [list, latest] = await Promise.all([fetchLayerVersions(), fetchAllLayers()])
      setVersions(list)
      setShapes(Object.fromEntries(latest.map((l) => [l.name, l.geojson.features])))
      setLoaded(true)
    } catch (err) {
      handleError(err)
    }
  }

  useEffect(() => {
    load()
    fetchSides().then(setSides).catch(handleError)
    fetchCountries()
      .then((list) => setCountryNames(Object.fromEntries(list.map((c) => [c.code, c.name_en]))))
      .catch(() => {}) // without names we just show the codes
  }, [])

  const nameOf = (code: string) => countryNames[code] ?? code

  // Versions → layers (one per name), each with its versions newest first
  const layers: Layer[] = useMemo(() => {
    const byName = new Map<string, LayerVersion[]>()
    for (const v of versions) byName.set(v.name, [...(byName.get(v.name) ?? []), v])
    return [...byName.values()].map((list) => {
      const sorted = [...list].sort((a, b) => b.snapshot_date.localeCompare(a.snapshot_date) || b.id - a.id)
      const top = sorted[0]
      return { name: top.name, side_id: top.side_id, side_name: top.side_name, side_color: top.side_color, country_code: top.country_code, hidden: sorted.some((v) => v.hidden), versions: sorted }
    })
  }, [versions])

  // Countries with layers, the one changed last first
  const countries = useMemo(() => {
    const last = new Map<string, string>()
    const count = new Map<string, number>()
    for (const l of layers) {
      count.set(l.country_code, (count.get(l.country_code) ?? 0) + 1)
      const d = l.versions[0].snapshot_date
      if ((last.get(l.country_code) ?? '') < d) last.set(l.country_code, d)
    }
    return [...count.keys()].sort((a, b) => (last.get(b) ?? '').localeCompare(last.get(a) ?? '')).map((code) => ({ code, n: count.get(code)! }))
  }, [layers])
  const current = openCountry || countries[0]?.code || ''

  const term = search.trim().toLowerCase()
  const shown = layers
    .filter((l) => (term ? l.name.toLowerCase().includes(term) || (l.side_name ?? '').toLowerCase().includes(term) : l.country_code === current))
    .sort((a, b) => Number(a.hidden) - Number(b.hidden) || b.versions[0].snapshot_date.localeCompare(a.versions[0].snapshot_date) || a.name.localeCompare(b.name))

  // Shown layers of this country that have not changed for a week, unless someone checked them since
  const stale = layers.filter((l) => {
    if (l.hidden || (term ? false : l.country_code !== current)) return false
    const top = l.versions[0]
    const age = now - new Date(`${top.snapshot_date}T12:00:00`).getTime()
    const checked = top.checked_at ? new Date(top.checked_at).getTime() : 0
    return age >= STALE_DAYS * DAY && now - checked >= STALE_DAYS * DAY
  })

  const sideOf = (l: Layer): Side => (l.side_id === null ? noSide(l.country_code) : (sides.find((s) => s.id === l.side_id) ?? { id: l.side_id, name: l.side_name ?? '', color: l.side_color, country_code: l.country_code }))

  // ---------- Actions ----------

  function openUpload(layer: Layer | null) {
    setUpload(layer?.name ?? '')
    setFile(null)
    setFolders(null)
    chosenFile.current = null
    setName(layer?.name ?? '')
    setCountry(layer?.country_code ?? current)
    setSideId(layer?.side_id ?? null)
    setPickedDate(null)
    setNote('')
    setError('')
    setMessage('')
    setMenu(null)
  }

  // Typing / picking a layer name. An existing layer → use its country and side.
  function changeName(value: string) {
    setName(value)
    const existing = layers.find((l) => l.name === value)
    if (existing) {
      setCountry(existing.country_code)
      setSideId(existing.side_id)
    }
  }

  // A file is chosen. For a new layer, its folders are read: each folder becomes its own layer.
  // A new version of one layer takes the whole file, so nothing to read.
  async function chooseFile(chosen: File | null) {
    setFile(chosen)
    setFolders(null)
    setError('')
    chosenFile.current = chosen
    if (!chosen || upload) return
    setReadingFile(true)
    try {
      const list = await fetchUploadFolders(chosen)
      if (chosenFile.current !== chosen) return
      // Only placemarks outside every folder: one layer, named in the Layer name field
      if (list.every((f) => f.name === null)) return
      const fileName = chosen.name.replace(/\.km[lz]$/i, '').trim()
      setFolders(list.map((f) => ({ ...f, on: true, layerName: (f.name ?? fileName).slice(0, 150) })))
    } catch (err) {
      if (chosenFile.current === chosen) handleError(err)
    } finally {
      if (chosenFile.current === chosen) setReadingFile(false)
    }
  }

  function changeFolder(index: number, change: Partial<FolderRow>) {
    setFolders((list) => list && list.map((f) => (f.index === index ? { ...f, ...change } : f)))
  }

  const chosenFolders = folders?.filter((f) => f.on) ?? []
  const folderNamesMissing = chosenFolders.some((f) => !f.layerName.trim())
  const layerCount = new Set(chosenFolders.map((f) => f.layerName.trim().toLowerCase())).size // folders with the same name make one layer
  const canUpload = !!file && !readingFile && country.length === 2 && (folders ? chosenFolders.length > 0 && !folderNamesMissing : true)

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault()
    if (!file || !canUpload) return
    setMessage('')
    setError('')
    const saveDate = pickedDate ?? todayText() // today = the moment of the click, not when the page was drawn
    setBusy(true)
    try {
      const parts = folders ? { layers: chosenFolders.map((f) => ({ folder: f.index, name: f.layerName.trim() })) } : { name: name.trim() }
      const result = await importLayer({ file, ...parts, sideId, country, date: saveDate, note: note.trim() || undefined })
      const saved = result.layers
      setMessage(
        saved.length === 1
          ? `Saved "${saved[0].name}" for ${showDate(saveDate)}: ${saved[0].areas} areas, ${saved[0].lines} lines, ${saved[0].icons} icons.`
          : `Saved ${saved.length} layers for ${showDate(saveDate)}: ${saved.map((l) => `"${l.name}"`).join(', ')}.`,
      )
      await load()
      setOpenCountry(sides.find((s) => s.id === sideId)?.country_code ?? country) // show it in its country
      setSearch('')
      setUpload(null)
    } catch (err) {
      handleError(err)
    } finally {
      setBusy(false)
    }
  }

  async function toggleHidden(layer: Layer) {
    setMessage('')
    setError('')
    setMenu(null)
    try {
      await setLayerHidden(layer.name, !layer.hidden)
      setVersions((list) => list.map((v) => (v.name === layer.name ? { ...v, hidden: !layer.hidden } : v)))
      setMessage(layer.hidden ? `"${layer.name}" is on the public map again.` : `"${layer.name}" is hidden from the public map.`)
    } catch (err) {
      handleError(err)
    }
  }

  async function checked(layer: Layer) {
    setError('')
    try {
      await markLayerChecked(layer.name)
      const at = new Date().toISOString()
      setVersions((list) => list.map((v) => (v.name === layer.name ? { ...v, checked_at: at } : v)))
    } catch (err) {
      handleError(err)
    }
  }

  async function remove(layer: Layer, v: LayerVersion) {
    // Say what visitors will see after: the older version, or nothing
    const isOnMap = layer.versions[0].id === v.id
    const next = layer.versions[1]
    const effect = !isOnMap ? '' : next ? ` The map will go back to the ${showDate(next.snapshot_date)} version.` : ` It's the only version: "${layer.name}" will disappear from the map.`
    if (!window.confirm(`Delete the ${showDate(v.snapshot_date)} version of "${layer.name}"?${effect} This can't be undone.`)) return
    setMessage('')
    setError('')
    try {
      await deleteLayerVersion(v.id)
      setVersions((list) => list.filter((x) => x.id !== v.id))
      if (layer.versions.length === 1) setPanel(null)
      if (isOnMap) load() // the card's drawing shows the older version now
    } catch (err) {
      handleError(err)
    }
  }

  async function restore(layer: Layer, v: LayerVersion) {
    const today = todayText()
    const top = layer.versions[0]
    const replaces = top.snapshot_date === today ? ` It replaces today's version (by ${top.created_by_username}).` : ''
    if (!window.confirm(`Put back the ${showDate(v.snapshot_date)} version of "${layer.name}"? It is saved as a new version dated today and shows on the map.${replaces}`)) return
    setBusy(true)
    setError('')
    try {
      await restoreLayerVersion(v.id)
      await load()
      setMessage(`The ${showDate(v.snapshot_date)} version of "${layer.name}" is on the map again (saved for today).`)
    } catch (err) {
      handleError(err)
    } finally {
      setBusy(false)
    }
  }

  // ---------- The layer editor (full screen) ----------

  if (editor) {
    const layer = layers.find((l) => l.name === editor.name)
    // The outline under the drawing: what the save will be compared with. Saving today replaces today's
    // version, so then it is the one before; otherwise it is the version on the map now.
    const top = layer?.versions[0]
    const prev = !top ? undefined : top.snapshot_date === todayText() ? layer.versions[1] : top
    return (
      <LayerEditor
        name={editor.name}
        side={editor.side}
        isNew={editor.isNew}
        // A new layer opens on its country's other layers (the editor falls back to the country's borders)
        current={editor.isNew ? layers.filter((l) => l.country_code === editor.side.country_code).flatMap((l) => shapes[l.name] ?? []) : (shapes[editor.name] ?? [])}
        previous={prev ? { id: prev.id, date: prev.snapshot_date } : null}
        editingDate={layer?.versions[0].snapshot_date ?? null}
        onClose={async (saved) => {
          setEditor(null)
          if (saved) {
            await load()
            setOpenCountry(editor.side.country_code)
            setMessage(`Saved "${editor.name}". It is on the public map now.`)
          }
        }}
      />
    )
  }

  const panelLayer = panel ? layers.find((l) => l.name === panel) : undefined

  return (
    <div className="ev-wrap" onClick={() => menu && setMenu(null)}>
      <div className="ev-main">
        <div className="adm-screen">
          <header className="adm-head">
            <h1>Frontlines</h1>
            <button type="button" className="abtn" onClick={() => openUpload(null)}>
              Upload KML / KMZ
            </button>
            <button
              type="button"
              className="abtn primary"
              onClick={() => {
                setCreating(true)
                setName('')
                setCountry(current)
                setSideId(null)
                setError('')
              }}
            >
              + New layer
            </button>
          </header>

          <div className="ev-filters">
            <nav aria-label="Countries" className="fl-countries">
              {countries.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  aria-pressed={!term && current === c.code}
                  className="fl-chip"
                  onClick={() => {
                    setOpenCountry(c.code)
                    setSearch('')
                    setPanel(null)
                  }}
                >
                  {nameOf(c.code)} · {c.n}
                </button>
              ))}
            </nav>
            <label className="ev-search" style={{ flex: '0 1 240px' }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
              <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find a layer, any country" aria-label="Find a layer" />
            </label>
          </div>

          {message && (
            <p className="adm-note ok" role="status" style={{ margin: 0 }}>
              {message}
            </p>
          )}
          {error && !upload && !creating && (
            <p className="adm-note bad" role="alert" style={{ margin: 0 }}>
              {error}
            </p>
          )}

          {stale.slice(0, 3).map((l) => {
            const days = Math.floor((now - new Date(`${l.versions[0].snapshot_date}T12:00:00`).getTime()) / DAY)
            return (
              <div key={l.name} className="adm-note warn">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#a15c00" strokeWidth="2" aria-hidden="true" style={{ flex: 'none', marginTop: 1 }}>
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
                <span className="grow">
                  <strong dir="auto">{l.name}</strong> has not changed for {days} days. Still right?
                </span>
                <button type="button" className="abtn small" onClick={() => checked(l)}>
                  Yes, still right
                </button>
                <button type="button" className="abtn small" onClick={() => setEditor({ name: l.name, side: sideOf(l), isNew: false })}>
                  Edit on map
                </button>
              </div>
            )
          })}

          {!loaded && !error && <p className="adm-empty">Loading layers…</p>}
          {loaded && layers.length === 0 && <p className="adm-empty">No frontlines yet. Draw the first layer with + New layer, or upload a KML / KMZ file.</p>}
          {loaded && layers.length > 0 && shown.length === 0 && <p className="adm-empty">No layer matches "{search}".</p>}

          <div className="fl-grid">
            {shown.map((l) => {
              const top = l.versions[0]
              const prev = l.versions[1]
              const diff = prev ? top.area_km2 - prev.area_km2 : 0
              const same = prev && Math.abs(diff) < 0.05 && top.shape_count === prev.shape_count
              const paths = thumbnail(shapes[l.name] ?? [], l.side_color)
              return (
                <article key={l.name} className={`fl-card${l.hidden ? ' off' : ''}${panel === l.name ? ' open' : ''}`}>
                  <div className="fl-thumb">
                    <svg width="100%" height="100%" viewBox="0 0 200 110" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
                      {paths.map((p, i) =>
                        p.kind === 'point' ? (
                          <circle key={i} cx={p.cx} cy={p.cy} r={2.5} fill={p.color} />
                        ) : (
                          <path key={i} d={p.d} fill={p.kind === 'area' ? p.color : 'none'} fillOpacity={p.kind === 'area' ? 0.35 : undefined} stroke={p.color} strokeWidth={p.kind === 'line' ? 2 : 1} strokeLinejoin="round" fillRule="evenodd" />
                        ),
                      )}
                    </svg>
                    <span className={`pill ${l.hidden ? 'false' : 'confirmed'}`}>{l.hidden ? 'Hidden' : 'On the map'}</span>
                  </div>
                  <div className="fl-body">
                    <h3>
                      <span className="fl-swatch" style={{ background: l.side_color }} aria-hidden="true" />
                      <bdi>{l.name}</bdi>
                    </h3>
                    <p className="fl-meta">
                      {l.side_name ?? 'No side'} · {top.shape_count} shapes · as of {showDate(top.snapshot_date)}
                    </p>
                    <p className={`fl-change${prev && !same && diff > 0 ? ' up' : ''}`}>
                      {!prev ? 'First version' : same ? `No change since ${showDate(prev.snapshot_date, true)}` : `${signedKm2(diff)} since ${showDate(prev.snapshot_date, true)}`}
                    </p>
                    <div className="fl-actions">
                      <button type="button" className="abtn dark grow" onClick={() => setEditor({ name: l.name, side: sideOf(l), isNew: false })}>
                        Edit on map
                      </button>
                      <button type="button" className="abtn" aria-expanded={panel === l.name} onClick={() => setPanel(panel === l.name ? null : l.name)}>
                        Versions · {l.versions.length}
                      </button>
                      <div className="fl-more">
                        <button
                          type="button"
                          className="abtn"
                          aria-label={`More for ${l.name}`}
                          aria-haspopup="menu"
                          aria-expanded={menu === l.name}
                          onClick={(e) => {
                            e.stopPropagation()
                            setMenu(menu === l.name ? null : l.name)
                          }}
                        >
                          ⋯
                        </button>
                        {menu === l.name && (
                          <div className="fl-menu" role="menu" onClick={(e) => e.stopPropagation()}>
                            <button type="button" role="menuitem" onClick={() => openUpload(l)}>
                              Upload a new version (KML / KMZ)
                            </button>
                            <button type="button" role="menuitem" onClick={() => toggleHidden(l)}>
                              {l.hidden ? 'Show on the public map' : 'Hide from the public map'}
                            </button>
                            <a role="menuitem" href={`/?country=${l.country_code}`} target="_blank" rel="noreferrer">
                              Open the public map
                            </a>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      </div>

      {panelLayer && (
        <VersionsPanel
          key={`${panelLayer.name}|${panelLayer.versions.map((v) => `${v.id}@${v.updated_at}`).join(',')}`} // a version saved or put back → read the shapes again
          layer={panelLayer}
          busy={busy}
          onClose={() => setPanel(null)}
          onRestore={(v) => restore(panelLayer, v)}
          onDelete={(v) => remove(panelLayer, v)}
          onError={handleError}
        />
      )}

      {upload !== null && (
        <div className="amodal-back" onMouseDown={(e) => e.target === e.currentTarget && !busy && setUpload(null)}>
          <form className="amodal" role="dialog" aria-modal="true" aria-labelledby="up-title" onSubmit={handleUpload} onKeyDown={(e) => e.key === 'Escape' && !busy && setUpload(null)}>
            <div className="amodal-head">
              <div className="t">
                <h2 id="up-title">{upload ? `New version of "${upload}"` : 'Upload frontlines'}</h2>
                <p>{upload ? 'The file replaces what visitors see. The older versions stay in Versions.' : 'Use the same layer name every time to add a new date.'}</p>
              </div>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setUpload(null)}>
                ✕
              </button>
            </div>
            <div className="amodal-body">
              {/* Suggests existing names, so a typo doesn't create a new layer */}
              <datalist id="layer-names">
                {layers.map((l) => (
                  <option key={l.name} value={l.name} />
                ))}
              </datalist>
              <label className="ev-field">
                KML or KMZ file
                <input type="file" accept=".kml,.kmz" onChange={(e) => chooseFile(e.target.files?.[0] ?? null)} required style={{ height: 'auto', padding: 8 }} />
                {readingFile && <span className="help">Reading the file's folders…</span>}
              </label>
              {/* One layer per folder of the file: the admin can rename each, or leave one out */}
              {folders && (
                <fieldset className="up-folders">
                  <legend>
                    {folders.length === 1 ? '1 folder' : `${folders.length} folders`} · each one is saved as its own layer
                  </legend>
                  {folders.map((f) => {
                    const typed = f.layerName.trim().toLowerCase()
                    const existing = typed ? layers.find((l) => l.name.toLowerCase() === typed) : undefined
                    const twice = typed !== '' && chosenFolders.filter((o) => o.layerName.trim().toLowerCase() === typed).length > 1
                    return (
                      <div key={f.index} className={`up-folder${f.on ? '' : ' off'}`}>
                        <input type="checkbox" checked={f.on} onChange={(e) => changeFolder(f.index, { on: e.target.checked })} aria-label={`Upload the folder ${f.name ?? 'outside every folder'}`} />
                        <div className="up-folder-main">
                          <div className="up-folder-title">
                            <bdi>{f.name ?? 'Outside every folder'}</bdi>
                            <span className="help">{shapeCount(f)}</span>
                          </div>
                          {f.on && (
                            <label className="ev-field">
                              <input
                                value={f.layerName}
                                onChange={(e) => changeFolder(f.index, { layerName: e.target.value })}
                                list="layer-names"
                                maxLength={150}
                                placeholder="Layer name"
                                aria-label={`Layer name for ${f.name ?? 'the placemarks outside every folder'}`}
                                aria-invalid={!f.layerName.trim()}
                                dir="auto"
                              />
                              <span className="help">
                                {!typed
                                  ? 'Give this layer a name.'
                                  : existing
                                    ? `Adds a new version of "${existing.name}" (${existing.side_name ?? 'no side'}, ${nameOf(existing.country_code)}).`
                                    : 'A new layer.'}
                                {twice && ' Folders with the same name are joined into one layer.'}
                              </span>
                            </label>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </fieldset>
              )}
              {/* A new version keeps its layer's country and side: only a new layer chooses them */}
              {!upload && (
                <div className="fl-sides">
                  <SidePicker sides={sides} country={country} sideId={sideId} onCountryChange={setCountry} onSideChange={setSideId} onSideCreated={(side) => setSides([...sides, side])} />
                </div>
              )}
              {folders && <p className="help up-side-help">The country and side are for the new layers. A layer that already exists keeps its own.</p>}
              <div className="two">
                {!upload && !folders && (
                  <label className="ev-field">
                    Layer name
                    <input value={name} onChange={(e) => changeName(e.target.value)} list="layer-names" placeholder="Taiz front" required dir="auto" />
                  </label>
                )}
                <label className="ev-field">
                  Situation as of
                  <input type="date" value={date} max={todayText()} onChange={(e) => setPickedDate(e.target.value || null)} required />
                </label>
              </div>
              <label className="ev-field">
                <span>
                  What changed <span className="help">· optional, for the team</span>
                </span>
                <textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} dir="auto" />
              </label>
              {error && (
                <p className="adm-note bad" role="alert" style={{ margin: 0 }}>
                  {error}
                </p>
              )}
            </div>
            <div className="amodal-foot">
              <button className="abtn" type="button" onClick={() => setUpload(null)}>
                Cancel
              </button>
              <button className="abtn primary" type="submit" disabled={busy || !canUpload}>
                {busy ? 'Uploading…' : folders && layerCount > 1 ? `Upload ${layerCount} layers and show on map` : 'Upload and show on map'}
              </button>
            </div>
          </form>
        </div>
      )}

      {creating && (
        <div className="amodal-back" onMouseDown={(e) => e.target === e.currentTarget && setCreating(false)}>
          <form
            className="amodal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-title"
            onKeyDown={(e) => e.key === 'Escape' && setCreating(false)}
            onSubmit={(e) => {
              e.preventDefault()
              // No side chosen = a layer of the country only
              const side = sides.find((s) => s.id === sideId) ?? (country.length === 2 ? noSide(country) : undefined)
              if (!side || !name.trim()) return
              setCreating(false)
              setEditor({ name: name.trim(), side, isNew: true })
            }}
          >
            <div className="amodal-head">
              <div className="t">
                <h2 id="new-title">New layer</h2>
                <p>Name it, choose its country and, if it has one, its side. Then draw it on the map.</p>
              </div>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setCreating(false)}>
                ✕
              </button>
            </div>
            <div className="amodal-body">
              <label className="ev-field">
                Layer name
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Taiz front" required autoFocus dir="auto" />
                {layers.some((l) => l.name.toLowerCase() === name.trim().toLowerCase()) && <span className="avail bad">A layer with this name already exists: use its Edit on map.</span>}
              </label>
              <div className="fl-sides">
                <SidePicker sides={sides} country={country} sideId={sideId} onCountryChange={setCountry} onSideChange={setSideId} onSideCreated={(side) => setSides([...sides, side])} />
              </div>
            </div>
            <div className="amodal-foot">
              <button className="abtn" type="button" onClick={() => setCreating(false)}>
                Cancel
              </button>
              <button className="abtn primary" type="submit" disabled={!name.trim() || country.length !== 2 || layers.some((l) => l.name.toLowerCase() === name.trim().toLowerCase())}>
                Start drawing
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

// ---------- The Versions panel: compare two versions, put one back, delete one ----------

function VersionsPanel({
  layer,
  busy,
  onClose,
  onRestore,
  onDelete,
  onError,
}: {
  layer: Layer
  busy: boolean
  onClose: () => void
  onRestore: (v: LayerVersion) => void
  onDelete: (v: LayerVersion) => void
  onError: (err: unknown) => void
}) {
  const vs = layer.versions
  const [newerId, setNewerId] = useState(vs[0].id)
  const [olderId, setOlderId] = useState<number | null>(vs[1]?.id ?? null)
  const [cache, setCache] = useState<Record<number, Feature[]>>({})
  const [showAll, setShowAll] = useState(false)

  // The shapes of the two versions being compared (each read once)
  // (cache is only read to skip versions already here)
  useEffect(() => {
    for (const id of [newerId, olderId]) {
      if (id === null || cache[id]) continue
      fetchLayerVersion(id)
        .then((v) => setCache((c) => ({ ...c, [id]: v.geojson.features })))
        .catch(onError)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newerId, olderId])

  const newer = cache[newerId] ?? null
  const older = olderId !== null ? (cache[olderId] ?? null) : null
  const change = useMemo(() => (newer && older ? changeBetween(older, newer) : null), [newer, older])
  const dateOf = (id: number | null) => vs.find((v) => v.id === id)?.snapshot_date ?? ''
  const list = showAll ? vs : vs.slice(0, 6)

  return (
    <aside className="ev-panel" aria-label={`Versions of ${layer.name}`}>
      <div className="ev-panel-head">
        <div className="t">
          <small>
            <bdi>{layer.name}</bdi> · {layer.side_name ?? 'No side'}
          </small>
          <h2>Versions</h2>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <div className="ev-panel-body">
        {vs.length > 1 && (
          <section className="ev-section">
            <div className="pick-map" style={{ height: 210 }}>
              <CompareMap older={older} newer={newer} gained={change?.gained ?? null} lost={change?.lost ?? null} color={layer.side_color} className="rv-mapbox" />
            </div>
            <div className="fl-legend">
              <span>
                <span className="fl-key dash" /> {olderId ? showDate(dateOf(olderId), true) : '—'}
              </span>
              <span>
                <span className="fl-key" style={{ background: layer.side_color, opacity: 0.7 }} /> Gained {change ? km2(change.gainedKm2) : '…'}
              </span>
              <span>
                <span className="fl-key" style={{ background: '#5b6670', opacity: 0.6 }} /> Lost {change ? km2(change.lostKm2) : '…'}
              </span>
            </div>
            <div className="ev-inline" style={{ gap: 8 }}>
              <label className="ev-field">
                Compare
                <select value={newerId} onChange={(e) => setNewerId(Number(e.target.value))}>
                  {vs.map((v, i) => (
                    <option key={v.id} value={v.id}>
                      {showDate(v.snapshot_date)}
                      {i === 0 ? ' (on the map)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="ev-field">
                with
                <select value={olderId ?? ''} onChange={(e) => setOlderId(Number(e.target.value))}>
                  {vs.map((v) => (
                    <option key={v.id} value={v.id}>
                      {showDate(v.snapshot_date)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>
        )}

        <ol className="fl-versions">
          {list.map((v, i) => (
            <li key={v.id}>
              <span className={i === 0 ? 'fl-dot on' : 'fl-dot'} aria-hidden="true" />
              <div className="grow">
                <div className="d">
                  {showDate(v.snapshot_date)} {i === 0 && <span className="muted-inline">· on the map</span>}
                </div>
                <div className="m">
                  {v.created_by_username} · {v.source ? SOURCE_LABEL[v.source] : 'saved'} · {v.shape_count} shapes · {km2(v.area_km2)}
                </div>
                {v.note && (
                  <div className="n" dir="auto">
                    "{v.note}"
                  </div>
                )}
                <div className="a">
                  {i > 0 && (
                    <button type="button" className="link-button" onClick={() => (setNewerId(vs[0].id), setOlderId(v.id))}>
                      Compare with now
                    </button>
                  )}
                  {i > 0 && (
                    <button type="button" className="link-button" disabled={busy} onClick={() => onRestore(v)}>
                      Put back as current
                    </button>
                  )}
                  <button type="button" className="link-button danger" disabled={busy} onClick={() => onDelete(v)}>
                    Delete
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ol>
        {vs.length > 6 && !showAll && (
          <button type="button" className="link-button" onClick={() => setShowAll(true)}>
            See {vs.length - 6} older versions
          </button>
        )}
      </div>
    </aside>
  )
}
