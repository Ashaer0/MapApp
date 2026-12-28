import { useEffect, useRef, useState, type FormEvent } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { createUnit, deleteUnit, fetchUnits, updateUnit } from '../api/orbat'
import { fetchSides } from '../api/sides'
import { getErrorMessage, isUnauthorized } from '../api/client'
import { AFFILIATIONS, ECHELONS, UNIT_TYPES, echelonLabel, symbolUrl, unitTypeLabel } from '../map/milsymbols'
import { parseCoordinates } from '../map/gis'
import { countryName } from '../map/filters'
import { MAP_STYLE, START_CENTER, START_ZOOM } from '../map/config'
import type { Affiliation, Echelon, OrbatUnit, OrbatUnitInput, Side, UnitType } from '../types'

interface Props {
  onLoggedOut: () => void
}

const EMPTY: OrbatUnitInput = {
  side_id: 0,
  parent_id: null,
  name: '',
  short_name: '',
  unit_type: 'infantry',
  echelon: 'brigade',
  affiliation: 'hostile',
  headquarters: false,
  lng: null,
  lat: null,
  commander: '',
  strength: '',
  equipment: '',
  description: '',
  source: '',
  sort_order: 0,
}

// The size one step below (a division's units are usually brigades): the default for a new sub-unit
function oneBelow(e: Echelon): Echelon {
  const i = ECHELONS.findIndex((x) => x.value === e)
  return i > 1 ? ECHELONS[i - 1].value : e
}

// Every unit under this one (to keep it out of its own "Belongs to" list)
function descendants(id: number, all: OrbatUnit[]): Set<number> {
  const found = new Set<number>()
  const walk = (parent: number) => {
    for (const u of all) {
      if (u.parent_id === parent && !found.has(u.id)) {
        found.add(u.id)
        walk(u.id)
      }
    }
  }
  walk(id)
  return found
}

// A small map in the form: click to place the unit, drag the symbol to move it
function PlacePicker({ value, onChange, preview }: { value: [number, number] | null; onChange: (p: [number, number]) => void; preview: string }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const markerRef = useRef<maplibregl.Marker | null>(null)
  const changeRef = useRef(onChange)
  useEffect(() => {
    changeRef.current = onChange
  }, [onChange])

  useEffect(() => {
    const map = new maplibregl.Map({
      container: boxRef.current!,
      style: MAP_STYLE,
      center: value ?? START_CENTER,
      zoom: value ? 8 : START_ZOOM,
      attributionControl: false,
    })
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    map.on('click', (e) => changeRef.current([e.lngLat.lng, e.lngLat.lat]))
    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
      markerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The unit's symbol on the small map, where it is
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (!value) {
      markerRef.current?.remove()
      markerRef.current = null
      return
    }
    if (!markerRef.current) {
      const img = document.createElement('img')
      img.className = 'orbat-pick-symbol'
      const marker = new maplibregl.Marker({ element: img, draggable: true }).setLngLat(value).addTo(map)
      marker.on('dragend', () => {
        const p = marker.getLngLat()
        changeRef.current([p.lng, p.lat])
      })
      markerRef.current = marker
    } else {
      markerRef.current.setLngLat(value)
    }
    ;(markerRef.current.getElement() as HTMLImageElement).src = preview
  }, [value, preview])

  return <div ref={boxRef} className="orbat-pick-map" aria-label="Click to place the unit" />
}

// Admin: the military units of each side (ORBAT), their chain of command and where they are on the map
export default function OrbatAdmin({ onLoggedOut }: Props) {
  const [units, setUnits] = useState<OrbatUnit[]>([])
  const [sides, setSides] = useState<Side[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [country, setCountry] = useState('')
  const [closed, setClosed] = useState<Set<number>>(new Set())

  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [form, setForm] = useState<OrbatUnitInput>(EMPTY)
  const [placeText, setPlaceText] = useState('')
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  function fail(err: unknown, set: (m: string) => void) {
    if (isUnauthorized(err)) onLoggedOut()
    else set(getErrorMessage(err))
  }

  useEffect(() => {
    Promise.all([fetchUnits(), fetchSides()])
      .then(([u, s]) => {
        setUnits(u)
        setSides(s)
        setLoaded(true)
        // Start on the country that has the most units, else the first one with sides
        const counts = new Map<string, number>()
        for (const x of u) counts.set(x.country_code, (counts.get(x.country_code) ?? 0) + 1)
        const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
        setCountry((c) => c || best || s[0]?.country_code || '')
      })
      .catch((err) => fail(err, setError))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const countries = [...new Set(sides.map((s) => s.country_code))].sort((a, b) => countryName(a).localeCompare(countryName(b)))
  const countrySides = sides.filter((s) => s.country_code === country)
  const set = <K extends keyof OrbatUnitInput>(key: K, value: OrbatUnitInput[K]) => setForm((f) => ({ ...f, [key]: value }))

  function setPlace(p: [number, number] | null) {
    const round = (n: number) => Math.round(n * 100000) / 100000
    setForm((f) => ({ ...f, lng: p ? round(p[0]) : null, lat: p ? round(p[1]) : null }))
    setPlaceText(p ? `${round(p[1])}, ${round(p[0])}` : '')
  }

  function startAdd(parent?: OrbatUnit) {
    const sideId = parent?.side_id ?? countrySides[0]?.id ?? 0
    setForm({
      ...EMPTY,
      side_id: sideId,
      parent_id: parent?.id ?? null,
      echelon: parent ? oneBelow(parent.echelon) : 'brigade',
      affiliation: parent?.affiliation ?? 'hostile',
      // A sub-unit starts next to its parent, so the admin only has to move it a little
      lng: parent?.lng ?? null,
      lat: parent?.lat ?? null,
    })
    setPlaceText(parent?.lat != null ? `${parent.lat}, ${parent.lng}` : '')
    setEditingId(null)
    setFormError(null)
    setMessage(null)
    setFormOpen(true)
  }

  function startEdit(u: OrbatUnit) {
    setForm({
      side_id: u.side_id,
      parent_id: u.parent_id,
      name: u.name,
      short_name: u.short_name ?? '',
      unit_type: u.unit_type,
      echelon: u.echelon,
      affiliation: u.affiliation,
      headquarters: u.headquarters,
      lng: u.lng,
      lat: u.lat,
      commander: u.commander ?? '',
      strength: u.strength ?? '',
      equipment: u.equipment ?? '',
      description: u.description ?? '',
      source: u.source ?? '',
      sort_order: u.sort_order,
    })
    setPlaceText(u.lat !== null ? `${u.lat}, ${u.lng}` : '')
    setEditingId(u.id)
    setFormError(null)
    setMessage(null)
    setFormOpen(true)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!form.side_id) return setFormError('Choose a side')
    setBusy(true)
    setFormError(null)
    try {
      const saved = editingId === null ? await createUnit(form) : await updateUnit(editingId, form)
      // A unit moved to another side takes its sub-units along: reload the list to get them right
      setUnits(await fetchUnits())
      setCountry(saved.country_code)
      setMessage(editingId === null ? `"${saved.name}" added.` : `"${saved.name}" saved.`)
      setFormOpen(false)
    } catch (err) {
      fail(err, setFormError)
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete(u: OrbatUnit) {
    const kids = units.filter((x) => x.parent_id === u.id).length
    const extra = kids > 0 ? `\n\nIts ${kids} sub-unit(s) are kept and move up to the top of the tree.` : ''
    if (!window.confirm(`Delete "${u.name}"?${extra}`)) return
    try {
      await deleteUnit(u.id)
      setUnits(await fetchUnits())
      setMessage(`"${u.name}" deleted.`)
    } catch (err) {
      fail(err, setError)
    }
  }

  // ---------- The form ----------

  if (formOpen) {
    const blocked = editingId === null ? new Set<number>() : descendants(editingId, units)
    const parents = units.filter((u) => u.side_id === form.side_id && u.id !== editingId && !blocked.has(u.id))
    const formSide = sides.find((s) => s.id === form.side_id)
    const formCountry = formSide?.country_code ?? country
    const preview = symbolUrl(form, formSide?.color ?? '#888888', 44)
    const place: [number, number] | null = form.lng !== null && form.lat !== null ? [form.lng, form.lat] : null

    return (
      <div className="stack">
        <div className="card back-row">
          <button type="button" className="btn btn-small btn-ghost" onClick={() => setFormOpen(false)}>
            ← Back to the units
          </button>
        </div>

        <form className="card orbat-form" onSubmit={handleSubmit}>
          <h2>{editingId === null ? 'Add a military unit' : 'Edit military unit'}</h2>

          <div className="orbat-form-top">
            <img className="orbat-preview" src={preview} alt="The unit's symbol" />
            <p className="muted">
              The symbol follows NATO APP-6: the frame shows the side (diamond = hostile, rectangle = friendly), the icon the kind of unit and
              the marks above it the size (X = brigade, XX = division…). It is filled with the side's color.
            </p>
          </div>

          <div className="row">
            <label>
              Side
              <select
                value={form.side_id || ''}
                onChange={(e) => setForm((f) => ({ ...f, side_id: Number(e.target.value), parent_id: null }))}
                required
              >
                <option value="">Choose…</option>
                {sides
                  .filter((s) => s.country_code === formCountry)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Belongs to
              <select value={form.parent_id ?? ''} onChange={(e) => set('parent_id', e.target.value ? Number(e.target.value) : null)}>
                <option value="">— Top of the tree —</option>
                {parents.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({echelonLabel(u.echelon)})
                  </option>
                ))}
              </select>
            </label>
          </div>
          {editingId !== null && <p className="hint">Moving a unit to another side moves its sub-units with it.</p>}

          <div className="row">
            <label>
              Name
              <input value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={150} placeholder="3rd Mechanized Brigade" required dir="auto" />
            </label>
            <label>
              Short name (on the map)
              <input value={form.short_name} onChange={(e) => set('short_name', e.target.value)} maxLength={40} placeholder="3 Mech Bde" dir="auto" />
            </label>
          </div>

          <div className="row">
            <label>
              Kind of unit
              <select value={form.unit_type} onChange={(e) => set('unit_type', e.target.value as UnitType)}>
                {UNIT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Size
              <select value={form.echelon} onChange={(e) => set('echelon', e.target.value as Echelon)}>
                {ECHELONS.map((x) => (
                  <option key={x.value} value={x.value}>
                    {x.label}
                    {x.mark ? ` (${x.mark})` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Frame
              <select value={form.affiliation} onChange={(e) => set('affiliation', e.target.value as Affiliation)}>
                {AFFILIATIONS.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="bulk-check">
            <input type="checkbox" checked={form.headquarters} onChange={(e) => set('headquarters', e.target.checked)} />
            Headquarters (a staff under the symbol)
          </label>

          <label>
            Place on the map
            <div className="orbat-place-row">
              <input
                value={placeText}
                onChange={(e) => {
                  setPlaceText(e.target.value)
                  const p = parseCoordinates(e.target.value)
                  if (p) setForm((f) => ({ ...f, lng: p[0], lat: p[1] }))
                  else if (!e.target.value.trim()) setForm((f) => ({ ...f, lng: null, lat: null }))
                }}
                placeholder="lat, lng — e.g. 15.35, 44.2 — or click the map"
              />
              {place && (
                <button type="button" className="btn btn-small btn-ghost" onClick={() => setPlace(null)}>
                  Not on the map
                </button>
              )}
            </div>
          </label>
          {placeText.trim() !== '' && !place && <p className="error">Coordinates not understood. Write them like 15.35, 44.2 or 15°21'N 44°12'E.</p>}
          <PlacePicker value={place} onChange={setPlace} preview={preview} />
          <p className="hint">Click the map to place the unit, drag its symbol to move it. Leave it empty to list the unit in the tree only.</p>

          <div className="row">
            <label>
              Commander
              <input value={form.commander} onChange={(e) => set('commander', e.target.value)} maxLength={150} dir="auto" />
            </label>
            <label>
              Strength
              <input value={form.strength} onChange={(e) => set('strength', e.target.value)} maxLength={100} placeholder="~3,000 / 4 battalions" dir="auto" />
            </label>
          </div>
          <label>
            Equipment
            <input value={form.equipment} onChange={(e) => set('equipment', e.target.value)} maxLength={500} placeholder="T-72B3, BMP-2, 2S1" dir="auto" />
          </label>
          <label>
            Description
            <textarea value={form.description} onChange={(e) => set('description', e.target.value)} maxLength={5000} rows={3} dir="auto" />
          </label>
          <div className="row">
            <label>
              Source
              <input value={form.source} onChange={(e) => set('source', e.target.value)} maxLength={500} placeholder="A link or a name" dir="auto" />
            </label>
            <label>
              Order among its siblings
              <input type="number" min={-10000} max={10000} value={form.sort_order} onChange={(e) => set('sort_order', Number(e.target.value) || 0)} />
            </label>
          </div>

          {formError && <p className="error">{formError}</p>}
          <div className="row">
            <button className="btn" type="submit" disabled={busy}>
              {busy ? 'Saving…' : editingId === null ? 'Add unit' : 'Save changes'}
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => setFormOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    )
  }

  // ---------- The tree, one per side ----------

  function toggle(id: number) {
    setClosed((old) => {
      const next = new Set(old)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function row(u: OrbatUnit, depth: number, list: OrbatUnit[]) {
    const kids = list.filter((x) => x.parent_id === u.id)
    const open = !closed.has(u.id)
    return (
      <li key={u.id}>
        <div className="orbat-row" style={{ paddingInlineStart: 6 + depth * 18 }}>
          {kids.length > 0 ? (
            <button type="button" className="forces-fold" aria-expanded={open} onClick={() => toggle(u.id)}>
              {open ? '▾' : '▸'}
            </button>
          ) : (
            <span className="forces-fold" />
          )}
          <img className="orbat-row-symbol" src={symbolUrl(u, u.side_color, 22)} alt="" />
          <span className="orbat-row-name" dir="auto">
            {u.name}
            <span className="muted">
              {' '}
              {[u.echelon !== 'none' ? echelonLabel(u.echelon) : '', unitTypeLabel(u.unit_type)].filter(Boolean).join(' · ')}
              {u.headquarters ? ' · HQ' : ''}
              {u.lng === null ? ' · not on the map' : ''}
            </span>
          </span>
          <span className="orbat-row-actions">
            <button type="button" className="btn btn-small btn-ghost" onClick={() => startAdd(u)} title="Add a unit under this one">
              + Sub-unit
            </button>
            <button type="button" className="btn btn-small btn-ghost" onClick={() => startEdit(u)}>
              Edit
            </button>
            <button type="button" className="btn btn-small btn-danger" onClick={() => handleDelete(u)}>
              Delete
            </button>
          </span>
        </div>
        {kids.length > 0 && open && <ul className="orbat-tree">{kids.map((k) => row(k, depth + 1, list))}</ul>}
      </li>
    )
  }

  const inCountry = units.filter((u) => u.country_code === country)

  return (
    <div className="card wide">
      <div className="list-header">
        <h2>Forces / ORBAT ({inCountry.length})</h2>
        <div className="list-controls">
          <select value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Country">
            {countries.map((c) => (
              <option key={c} value={c}>
                {countryName(c)} ({units.filter((u) => u.country_code === c).length})
              </option>
            ))}
          </select>
          <button className="btn btn-small" onClick={() => startAdd()} disabled={countrySides.length === 0}>
            Add unit
          </button>
        </div>
      </div>

      {message && <p className="success">{message}</p>}
      {error && <p className="error">{error}</p>}
      {loaded && sides.length === 0 && <p className="muted-line">No sides yet. Add a side in the Frontlines tab first: units belong to a side.</p>}
      {loaded && countrySides.length > 0 && inCountry.length === 0 && !error && (
        <p className="muted-line">No units in {countryName(country)} yet. Add the top units first (armies, divisions), then their sub-units with "+ Sub-unit".</p>
      )}

      {countrySides.map((side) => {
        const list = inCountry.filter((u) => u.side_id === side.id)
        if (list.length === 0) return null
        const tops = list.filter((u) => u.parent_id === null || !list.some((p) => p.id === u.parent_id))
        return (
          <section key={side.id} className="orbat-side">
            <h3>
              <span className="side-dot" style={{ background: side.color }} /> {side.name} <span className="muted">({list.length})</span>
            </h3>
            <ul className="orbat-tree">{tops.map((u) => row(u, 0, list))}</ul>
          </section>
        )
      })}
    </div>
  )
}
