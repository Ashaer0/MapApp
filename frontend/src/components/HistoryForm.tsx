import { useEffect, useState } from 'react'
import { articleImageUrl, toEditorHtml, toSavedHtml, uploadArticleImage } from '../api/articles'
import { getErrorMessage, isUnauthorized } from '../api/client'
import { createStory, updateStory } from '../api/history'
import { fetchWeapons } from '../api/weapons'
import type { ArticleLanguage, HistoryEvent, HistoryInput, HistoryStatus, MoverKind, Weapon } from '../types'
import CountrySelect from './CountrySelect'
import RichEditor from './RichEditor'

interface Props {
  story: HistoryEvent | null // null = a new story
  onDirtyChange: (dirty: boolean) => void
  onLoggedOut: () => void
}

const KINDS: { value: MoverKind; label: string }[] = [
  { value: 'plane', label: 'Plane' },
  { value: 'helicopter', label: 'Helicopter' },
  { value: 'drone', label: 'Drone' },
  { value: 'ship', label: 'Ship' },
  { value: 'vehicle', label: 'Vehicle' },
  { value: 'missile', label: 'Missile' },
]

// The children while they're being edited. Places are text ("10.49, -66.91", as Google Maps copies them)
// and are turned into numbers only when saving. `key` is just for React's lists.
interface StepDraft {
  key: number
  happens_at: string
  title: string
  body: string
  image_id: number | null
  source: string
  camera: string // "lat, lng" or '' = the camera doesn't move
  zoom: string
}
interface MoverDraft {
  key: number
  kind: MoverKind
  label: string
  from: string
  to: string
  departs_at: string
  arrives_at: string
  approximate: boolean
  weapon_id: string // '' = no weapon
}
interface WeaponDraft {
  key: number
  weapon_id: string
  note: string
}

let nextKey = 1
const newKey = () => nextKey++

const pointText = (lat: number | null, lng: number | null) => (lat === null || lng === null ? '' : `${lat}, ${lng}`)

// "10.49, -66.91" → { lat, lng }. Throws a message the admin understands.
function parsePoint(text: string, field: string): { lat: number; lng: number } {
  const parts = text.split(',').map((p) => Number(p.trim()))
  if (parts.length !== 2 || parts.some((n) => !Number.isFinite(n)) || Math.abs(parts[0]) > 90 || Math.abs(parts[1]) > 180) {
    throw new Error(`${field}: write "latitude, longitude", e.g. 10.49, -66.91`)
  }
  return { lat: parts[0], lng: parts[1] }
}

// The form to write or edit one story: the story itself, then its steps, movers and weapons.
export default function HistoryForm({ story, onDirtyChange, onLoggedOut }: Props) {
  const [saved, setSaved] = useState<HistoryEvent | null>(story)

  // The parent
  const [title, setTitle] = useState(story?.title ?? '')
  const [summary, setSummary] = useState(story?.summary ?? '')
  const [language, setLanguage] = useState<ArticleLanguage>(story?.language ?? 'en')
  const [country, setCountry] = useState(story?.country_code ?? '')
  const [labelAt, setLabelAt] = useState(story ? pointText(story.label_lat, story.label_lng) : '')
  const [startsAt, setStartsAt] = useState(story?.starts_at ?? '')
  const [endsAt, setEndsAt] = useState(story?.ends_at ?? '')
  const [timeLabel, setTimeLabel] = useState(story?.time_label ?? '')
  const [coverId, setCoverId] = useState<number | null>(story?.cover_image_id ?? null)
  const [why, setWhy] = useState(toEditorHtml(story?.why ?? ''))
  const [sources, setSources] = useState(story?.sources ?? '')

  // The children
  const [steps, setSteps] = useState<StepDraft[]>(
    (story?.steps ?? []).map((s) => ({
      key: newKey(),
      happens_at: s.happens_at,
      title: s.title,
      body: s.body,
      image_id: s.image_id,
      source: s.source,
      camera: pointText(s.camera_lat, s.camera_lng),
      zoom: s.camera_zoom === null ? '' : String(s.camera_zoom),
    })),
  )
  const [movers, setMovers] = useState<MoverDraft[]>(
    (story?.movers ?? []).map((m) => ({
      key: newKey(),
      kind: m.kind,
      label: m.label,
      from: pointText(m.from_lat, m.from_lng),
      to: pointText(m.to_lat, m.to_lng),
      departs_at: m.departs_at,
      arrives_at: m.arrives_at,
      approximate: m.approximate,
      weapon_id: m.weapon_id === null ? '' : String(m.weapon_id),
    })),
  )
  const [weaponsUsed, setWeaponsUsed] = useState<WeaponDraft[]>(
    (story?.weapons ?? []).map((w) => ({ key: newKey(), weapon_id: String(w.weapon_id), note: w.note })),
  )

  const [allWeapons, setAllWeapons] = useState<Weapon[]>([])
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    fetchWeapons()
      .then(setAllWeapons)
      .catch(() => setError('Could not load the weapons list'))
  }, [])

  function touched() {
    setMessage('')
    onDirtyChange(true)
  }
  function changed<T>(set: (value: T) => void) {
    return (value: T) => {
      set(value)
      touched()
    }
  }

  // Change one field of one row in a list (steps, movers or weapons)
  function editRow<T extends { key: number }>(set: React.Dispatch<React.SetStateAction<T[]>>, key: number, patch: Partial<T>) {
    set((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)))
    touched()
  }
  function removeRow<T extends { key: number }>(set: React.Dispatch<React.SetStateAction<T[]>>, key: number) {
    set((rows) => rows.filter((r) => r.key !== key))
    touched()
  }

  function handleError(err: unknown) {
    if (isUnauthorized(err)) onLoggedOut()
    else setError(getErrorMessage(err))
  }

  async function upload(file: File | undefined): Promise<number | null> {
    if (!file) return null
    setError('')
    setUploading(true)
    try {
      return await uploadArticleImage(file)
    } catch (err) {
      handleError(err)
      return null
    } finally {
      setUploading(false)
    }
  }

  // The editor's Picture button: errors become a message the editor shows under its toolbar
  async function uploadForEditor(file: File): Promise<string> {
    try {
      return articleImageUrl(await uploadArticleImage(file))
    } catch (err) {
      if (isUnauthorized(err)) onLoggedOut()
      throw new Error(getErrorMessage(err), { cause: err })
    }
  }

  // The form's text fields → what the API expects. Throws a message if a place is written wrong.
  function buildInput(status: HistoryStatus): HistoryInput {
    if (title.trim() === '') throw new Error('Write a title')
    if (!country) throw new Error('Choose the country')
    if (!startsAt || !endsAt) throw new Error('Choose when the timeline starts and ends')
    const label = parsePoint(labelAt, 'Map label')

    return {
      title,
      summary,
      why: toSavedHtml(why),
      language,
      country,
      label_lng: label.lng,
      label_lat: label.lat,
      starts_at: startsAt,
      ends_at: endsAt,
      time_label: timeLabel,
      sources,
      cover_image_id: coverId,
      status,
      steps: steps.map((s, i) => {
        if (!s.happens_at || s.title.trim() === '') throw new Error(`Step ${i + 1}: give it a time and a title`)
        let camera = null
        if (s.camera.trim() !== '') {
          const zoom = Number(s.zoom)
          if (!Number.isFinite(zoom) || zoom < 1 || zoom > 18) throw new Error(`Step ${i + 1}: the zoom must be from 1 (world) to 18 (street)`)
          camera = { ...parsePoint(s.camera, `Step ${i + 1} camera`), zoom }
        }
        return { happens_at: s.happens_at, title: s.title, body: s.body, image_id: s.image_id, source: s.source, camera }
      }),
      movers: movers.map((m, i) => {
        const name = `Mover ${i + 1}`
        if (!m.departs_at || !m.arrives_at) throw new Error(`${name}: choose when it leaves and arrives`)
        const from = parsePoint(m.from, `${name} start`)
        const to = parsePoint(m.to, `${name} end`)
        return {
          kind: m.kind,
          label: m.label,
          from_lng: from.lng,
          from_lat: from.lat,
          to_lng: to.lng,
          to_lat: to.lat,
          departs_at: m.departs_at,
          arrives_at: m.arrives_at,
          approximate: m.approximate,
          weapon_id: m.weapon_id === '' ? null : Number(m.weapon_id),
        }
      }),
      weapons: weaponsUsed
        .filter((w) => w.weapon_id !== '') // an empty row is skipped
        .map((w) => ({ weapon_id: Number(w.weapon_id), note: w.note })),
    }
  }

  async function save(status: HistoryStatus) {
    setError('')
    setMessage('')
    let input: HistoryInput
    try {
      input = buildInput(status)
    } catch (err) {
      return setError(err instanceof Error ? err.message : 'Check the form')
    }

    setSaving(true)
    try {
      const result = saved ? await updateStory(saved.id, input) : await createStory(input)
      setSaved(result)
      onDirtyChange(false)
      setMessage(
        status === 'draft'
          ? saved?.status === 'published'
            ? 'Moved to drafts: visitors don’t see it anymore.'
            : 'Draft saved. Only admins can see it.'
          : saved?.status === 'published'
            ? 'Changes saved and live.'
            : 'Published: visitors can see it now.',
      )
    } catch (err) {
      handleError(err)
    } finally {
      setSaving(false)
    }
  }

  // The weapons dropdown, grouped by country
  const byCountry = new Map<string, Weapon[]>()
  for (const w of allWeapons) byCountry.set(w.country_name, [...(byCountry.get(w.country_name) ?? []), w])
  const weaponOptions = (
    <>
      <option value="">None</option>
      {[...byCountry.entries()].map(([name, list]) => (
        <optgroup key={name} label={name}>
          {list.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name} ({w.type_name}, {w.range_km} km)
            </option>
          ))}
        </optgroup>
      ))}
    </>
  )

  const isPublished = saved?.status === 'published'
  const dir = language === 'ar' ? 'rtl' : 'ltr'

  return (
    <form className="card wide article-form history-form" onSubmit={(e) => e.preventDefault()}>
      <div className="list-header">
        <h2>{saved ? 'Edit story' : 'New story'}</h2>
        {saved && <span className={isPublished ? 'pill-ok' : 'pill-muted'}>{isPublished ? 'Published' : 'Draft'}</span>}
      </div>

      {/* ---------- The story ---------- */}

      <div className="row">
        <label className="grow">
          Title
          <input value={title} onChange={(e) => changed(setTitle)(e.target.value)} maxLength={200} dir="auto" placeholder="A neutral title, e.g. The US operation in Caracas" />
        </label>
        <label>
          Language
          <select value={language} onChange={(e) => changed(setLanguage)(e.target.value as ArticleLanguage)}>
            <option value="en">English</option>
            <option value="ar">العربية (Arabic)</option>
          </select>
        </label>
      </div>

      <label>
        <span>
          Summary <span className="field-note">(one or two lines, {summary.length}/400)</span>
        </span>
        <textarea value={summary} onChange={(e) => changed(setSummary)(e.target.value)} maxLength={400} rows={2} dir="auto" />
      </label>

      <div className="row">
        <label className="grow">
          <span>
            Country <span className="field-note">(gets the gold border)</span>
          </span>
          <CountrySelect value={country} onChange={changed(setCountry)} />
        </label>
        <label className="grow">
          <span>
            Map label place <span className="field-note">(latitude, longitude)</span>
          </span>
          <input value={labelAt} onChange={(e) => changed(setLabelAt)(e.target.value)} placeholder="8.2, -66.4" />
        </label>
      </div>

      <div className="row">
        <label>
          Timeline starts
          <input type="datetime-local" value={startsAt} onChange={(e) => changed(setStartsAt)(e.target.value)} />
        </label>
        <label>
          Timeline ends
          <input type="datetime-local" value={endsAt} onChange={(e) => changed(setEndsAt)(e.target.value)} />
        </label>
        <label className="grow">
          <span>
            Clock <span className="field-note">(local time of the event)</span>
          </span>
          <input value={timeLabel} onChange={(e) => changed(setTimeLabel)(e.target.value)} maxLength={60} placeholder="Caracas time (UTC−4)" />
        </label>
      </div>

      <div className="field">
        <span className="field-label">
          Cover picture <span className="field-note">(optional, max 2 MB)</span>
        </span>
        {coverId !== null ? (
          <div className="cover-preview">
            <img src={articleImageUrl(coverId)} alt="The cover picture" />
            <button type="button" className="btn btn-small btn-ghost" onClick={() => changed(setCoverId)(null)}>
              Remove
            </button>
          </div>
        ) : (
          <input
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            disabled={uploading}
            onChange={async (e) => {
              const id = await upload(e.target.files?.[0])
              if (id !== null) changed(setCoverId)(id)
            }}
          />
        )}
      </div>

      <div className="field">
        <span className="field-label">Why it happened</span>
        <RichEditor initialHtml={why} onChange={changed(setWhy)} dir={dir} onUploadImage={uploadForEditor} />
      </div>

      {/* ---------- Child 1: steps ---------- */}

      <div className="history-section">
        <div className="list-header">
          <h3>Steps ({steps.length})</h3>
          <button
            type="button"
            className="btn btn-small"
            onClick={() => {
              setSteps((list) => [
                ...list,
                { key: newKey(), happens_at: list.at(-1)?.happens_at ?? startsAt, title: '', body: '', image_id: null, source: '', camera: '', zoom: '' },
              ])
              touched()
            }}
          >
            Add step
          </button>
        </div>
        <p className="hint">The cards of "How it happened". On the map they open in time order, whatever the order here.</p>

        {steps.map((s, i) => (
          <div key={s.key} className="history-item">
            <div className="history-item-head">
              <strong>Step {i + 1}</strong>
              <button type="button" className="btn btn-small btn-ghost" onClick={() => removeRow(setSteps, s.key)}>
                Remove
              </button>
            </div>
            <div className="row">
              <label>
                Time
                <input type="datetime-local" value={s.happens_at} onChange={(e) => editRow(setSteps, s.key, { happens_at: e.target.value })} />
              </label>
              <label className="grow">
                Title
                <input value={s.title} onChange={(e) => editRow(setSteps, s.key, { title: e.target.value })} maxLength={200} dir="auto" />
              </label>
            </div>
            <label>
              Text
              <textarea value={s.body} onChange={(e) => editRow(setSteps, s.key, { body: e.target.value })} maxLength={2000} rows={3} dir="auto" />
            </label>
            <label>
              <span>
                Source <span className="field-note">(where this step's facts come from)</span>
              </span>
              <input value={s.source} onChange={(e) => editRow(setSteps, s.key, { source: e.target.value })} maxLength={500} />
            </label>
            <div className="row">
              <label className="grow">
                <span>
                  Camera <span className="field-note">(optional: latitude, longitude)</span>
                </span>
                <input value={s.camera} onChange={(e) => editRow(setSteps, s.key, { camera: e.target.value })} placeholder="11.35, -66.7" />
              </label>
              <label className="short">
                <span>
                  Zoom <span className="field-note">(1–18)</span>
                </span>
                <input type="number" min={1} max={18} step={0.5} value={s.zoom} onChange={(e) => editRow(setSteps, s.key, { zoom: e.target.value })} />
              </label>
            </div>
            <div className="field">
              <span className="field-label">
                Picture <span className="field-note">(optional)</span>
              </span>
              {s.image_id !== null ? (
                <div className="cover-preview">
                  <img src={articleImageUrl(s.image_id)} alt={`Picture of step ${i + 1}`} />
                  <button type="button" className="btn btn-small btn-ghost" onClick={() => editRow(setSteps, s.key, { image_id: null })}>
                    Remove
                  </button>
                </div>
              ) : (
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  disabled={uploading}
                  onChange={async (e) => {
                    const id = await upload(e.target.files?.[0])
                    if (id !== null) editRow(setSteps, s.key, { image_id: id })
                  }}
                />
              )}
            </div>
          </div>
        ))}
      </div>

      {/* ---------- Child 2: movers ---------- */}

      <div className="history-section">
        <div className="list-header">
          <h3>Movers ({movers.length})</h3>
          <button
            type="button"
            className="btn btn-small"
            onClick={() => {
              setMovers((list) => [
                ...list,
                { key: newKey(), kind: 'plane', label: '', from: '', to: '', departs_at: startsAt, arrives_at: endsAt, approximate: true, weapon_id: '' },
              ])
              touched()
            }}
          >
            Add mover
          </button>
        </div>
        <p className="hint">What flies or drives on the map, from a start to an end, between two times. Tip: in Google Maps, right-click a place to copy its "latitude, longitude".</p>

        {movers.map((m, i) => (
          <div key={m.key} className="history-item">
            <div className="history-item-head">
              <strong>Mover {i + 1}</strong>
              <button type="button" className="btn btn-small btn-ghost" onClick={() => removeRow(setMovers, m.key)}>
                Remove
              </button>
            </div>
            <div className="row">
              <label>
                Type
                <select value={m.kind} onChange={(e) => editRow(setMovers, m.key, { kind: e.target.value as MoverKind })}>
                  {KINDS.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grow">
                <span>
                  Label <span className="field-note">(optional)</span>
                </span>
                <input value={m.label} onChange={(e) => editRow(setMovers, m.key, { label: e.target.value })} maxLength={120} placeholder="Aircraft group 1" dir="auto" />
              </label>
            </div>
            <div className="row">
              <label className="grow">
                From (latitude, longitude)
                <input value={m.from} onChange={(e) => editRow(setMovers, m.key, { from: e.target.value })} placeholder="28.4, -80.6" />
              </label>
              <label className="grow">
                To (latitude, longitude)
                <input value={m.to} onChange={(e) => editRow(setMovers, m.key, { to: e.target.value })} placeholder="10.49, -66.91" />
              </label>
            </div>
            <div className="row">
              <label>
                Leaves
                <input type="datetime-local" value={m.departs_at} onChange={(e) => editRow(setMovers, m.key, { departs_at: e.target.value })} />
              </label>
              <label>
                Arrives
                <input type="datetime-local" value={m.arrives_at} onChange={(e) => editRow(setMovers, m.key, { arrives_at: e.target.value })} />
              </label>
              <label className="grow">
                <span>
                  Weapon <span className="field-note">(optional)</span>
                </span>
                <select value={m.weapon_id} onChange={(e) => editRow(setMovers, m.key, { weapon_id: e.target.value })}>
                  {weaponOptions}
                </select>
              </label>
            </div>
            <label className="check">
              <input type="checkbox" checked={m.approximate} onChange={(e) => editRow(setMovers, m.key, { approximate: e.target.checked })} />
              The route and times are approximate (visitors see "approximate")
            </label>
          </div>
        ))}
      </div>

      {/* ---------- Child 3: weapons used ---------- */}

      <div className="history-section">
        <div className="list-header">
          <h3>Weapons used ({weaponsUsed.filter((w) => w.weapon_id !== '').length})</h3>
          <button
            type="button"
            className="btn btn-small"
            onClick={() => {
              setWeaponsUsed((list) => [...list, { key: newKey(), weapon_id: '', note: '' }])
              touched()
            }}
          >
            Add weapon
          </button>
        </div>
        <p className="hint">From the Weapons tab. A weapon that's missing must be added there first.</p>

        {weaponsUsed.map((w) => (
          <div key={w.key} className="row history-weapon">
            <label className="grow">
              Weapon
              <select value={w.weapon_id} onChange={(e) => editRow(setWeaponsUsed, w.key, { weapon_id: e.target.value })}>
                {weaponOptions}
              </select>
            </label>
            <label className="grow">
              <span>
                Note <span className="field-note">(optional)</span>
              </span>
              <input value={w.note} onChange={(e) => editRow(setWeaponsUsed, w.key, { note: e.target.value })} maxLength={300} placeholder="Reported: 2 used" dir="auto" />
            </label>
            <button type="button" className="btn btn-small btn-ghost" onClick={() => removeRow(setWeaponsUsed, w.key)}>
              Remove
            </button>
          </div>
        ))}
      </div>

      <label>
        <span>
          Sources <span className="field-note">(one per line: links or names)</span>
        </span>
        <textarea value={sources} onChange={(e) => changed(setSources)(e.target.value)} maxLength={5000} rows={3} />
      </label>

      {error && <p className="error">{error}</p>}
      {message && <p className="success">{message}</p>}

      <div className="form-actions">
        {isPublished ? (
          <>
            <button type="button" className="btn" disabled={saving || uploading} onClick={() => save('published')}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
            <button type="button" className="btn btn-ghost" disabled={saving || uploading} onClick={() => save('draft')}>
              Unpublish
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-ghost" disabled={saving || uploading} onClick={() => save('draft')}>
              {saving ? 'Saving…' : 'Save draft'}
            </button>
            <button type="button" className="btn" disabled={saving || uploading} onClick={() => save('published')}>
              Publish
            </button>
          </>
        )}
      </div>
    </form>
  )
}