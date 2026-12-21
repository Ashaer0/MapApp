import { useEffect, useState } from 'react'
import {
  createAd,
  deleteAd,
  fetchAdminAds,
  FORMAT_LABELS,
  guessFromCode,
  PLACEMENT_LABELS,
  PLACEMENTS_FOR,
  setAdEnabled,
  updateAd,
} from '../api/ads'
import { getErrorMessage, isUnauthorized } from '../api/client'
import { BannerFrame } from './Ads'
import type { AdDevice, AdFormat, AdPlacement, AdUnit, AdUnitInput } from '../types'

interface Props {
  onLoggedOut: () => void
}

const FORMATS = Object.keys(FORMAT_LABELS) as AdFormat[]
const PLACEMENTS = Object.keys(PLACEMENT_LABELS) as AdPlacement[]
const DEVICE_LABELS: Record<AdDevice, string> = { all: 'All devices', desktop: 'Computers only', mobile: 'Phones only' }

const EMPTY: AdUnitInput = {
  name: '',
  format: 'banner',
  placement: 'side_panel',
  code: '',
  width: null,
  height: null,
  device: 'all',
  enabled: true,
  sort: 0,
}

// What each kind is, for the form
const FORMAT_HINTS: Record<AdFormat, string> = {
  popunder: 'Opens the advertiser in a new tab behind the site, at most once in a while. Runs on every page.',
  social_bar: 'A small notification-style ad in the corner of the screen. Runs on every page.',
  native: 'Ads that look like a list of articles. Shown in the place you choose.',
  banner: 'A picture ad of a fixed size. Shown in the place you choose. Pick a size that fits it: 300x250 or 320x50 in the side panel, 728x90 or 468x60 at the bottom of the map, 160x600 beside articles.',
  smartlink: 'Only a link: shown as a small "Sponsored" link. Paste the address, not code.',
}

// The Ads tab: the ad units from the ad network (Adsterra → GET CODE) and where each one shows on the site.
export default function AdsAdmin({ onLoggedOut }: Props) {
  const [ads, setAds] = useState<AdUnit[]>([])
  const [loaded, setLoaded] = useState(false)
  const [editing, setEditing] = useState<number | 'new' | null>(null) // the unit in the form
  const [form, setForm] = useState<AdUnitInput>(EMPTY)
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  function handleError(err: unknown) {
    if (isUnauthorized(err)) onLoggedOut()
    else setError(getErrorMessage(err))
  }

  useEffect(() => {
    fetchAdminAds()
      .then((list) => {
        setAds(list)
        setLoaded(true)
      })
      .catch(handleError)
  }, [])

  function openForm(ad: AdUnit | null) {
    setError('')
    setMessage('')
    setPreview(false)
    setEditing(ad ? ad.id : 'new')
    setForm(ad ? { ...ad } : EMPTY)
  }

  function set<K extends keyof AdUnitInput>(key: K, value: AdUnitInput[K]) {
    setForm((f) => {
      const next = { ...f, [key]: value }
      // A new kind: keep the place if it allows it, or take its first one
      if (key === 'format' && !PLACEMENTS_FOR[next.format].includes(next.placement)) next.placement = PLACEMENTS_FOR[next.format][0]
      return next
    })
  }

  // Pasting the code fills in the kind and the size when the code shows them
  function pasteCode(code: string) {
    setForm((f) => {
      const guess = guessFromCode(code)
      const next = { ...f, code }
      if (guess.format && f.code.trim() === '') {
        next.format = guess.format
        if (!PLACEMENTS_FOR[next.format].includes(next.placement)) next.placement = PLACEMENTS_FOR[next.format][0]
      }
      if (guess.width) next.width = guess.width
      if (guess.height) next.height = guess.height
      if (!f.name.trim() && guess.format) {
        next.name = guess.format === 'banner' && guess.width ? `Banner ${guess.width}x${guess.height}` : FORMAT_LABELS[guess.format]
      }
      return next
    })
    setPreview(false)
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setMessage('')
    setBusy(true)
    try {
      if (editing === 'new') {
        const saved = await createAd(form)
        setAds((list) => [...list, saved])
        setMessage(`"${saved.name}" added.`)
      } else if (editing !== null) {
        const saved = await updateAd(editing, form)
        setAds((list) => list.map((a) => (a.id === saved.id ? saved : a)))
        setMessage(`"${saved.name}" saved.`)
      }
      setEditing(null)
    } catch (err) {
      handleError(err)
    } finally {
      setBusy(false)
    }
  }

  async function toggle(ad: AdUnit) {
    setError('')
    try {
      await setAdEnabled(ad.id, !ad.enabled)
      setAds((list) => list.map((a) => (a.id === ad.id ? { ...a, enabled: !ad.enabled } : a)))
    } catch (err) {
      handleError(err)
    }
  }

  async function remove(ad: AdUnit) {
    if (!window.confirm(`Delete "${ad.name}"? To stop it for a while, turn it off instead.`)) return
    setError('')
    try {
      await deleteAd(ad.id)
      setAds((list) => list.filter((a) => a.id !== ad.id))
      if (editing === ad.id) setEditing(null)
    } catch (err) {
      handleError(err)
    }
  }

  // The list in the order of the site's places
  const sorted = [...ads].sort(
    (a, b) => PLACEMENTS.indexOf(a.placement) - PLACEMENTS.indexOf(b.placement) || a.sort - b.sort || a.id - b.id,
  )
  const onCount = ads.filter((a) => a.enabled).length
  const isLink = form.format === 'smartlink'
  const canPreview = (form.format === 'banner' && form.width && form.height) || form.format === 'native'

  return (
    <div className="card wide">
      <div className="list-header">
        <h2>Ads</h2>
        {editing === null && (
          <button className="btn" onClick={() => openForm(null)}>
            Add ad unit
          </button>
        )}
      </div>
      <p className="hint">
        In Adsterra, open Websites → GET CODE next to a unit, copy the code and paste it here, then choose where it shows. Changes reach
        visitors within a minute.
      </p>

      {error && <p className="error">{error}</p>}
      {message && <p className="success">{message}</p>}

      {editing !== null && (
        <form className="ad-form" onSubmit={save}>
          <h3 className="ad-form-title">{editing === 'new' ? 'New ad unit' : 'Edit ad unit'}</h3>

          <label>
            {isLink ? 'Smartlink address' : 'Ad code (from GET CODE)'}
            <textarea
              value={form.code}
              onChange={(e) => pasteCode(e.target.value)}
              rows={isLink ? 2 : 7}
              spellCheck={false}
              dir="ltr"
              style={{ fontFamily: 'monospace', fontSize: 12 }}
              placeholder={isLink ? 'https://…' : '<script type="text/javascript"> … </script>'}
              required
            />
          </label>

          <div className="ad-form-row">
            <label>
              Kind
              <select value={form.format} onChange={(e) => set('format', e.target.value as AdFormat)}>
                {FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {FORMAT_LABELS[f]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Name (only for you)
              <input value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={100} required />
            </label>
          </div>
          <p className="hint">{FORMAT_HINTS[form.format]}</p>

          <div className="ad-form-row">
            <label>
              Where it shows
              <select value={form.placement} onChange={(e) => set('placement', e.target.value as AdPlacement)}>
                {PLACEMENTS_FOR[form.format].map((p) => (
                  <option key={p} value={p}>
                    {PLACEMENT_LABELS[p]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Devices
              <select value={form.device} onChange={(e) => set('device', e.target.value as AdDevice)}>
                {(Object.keys(DEVICE_LABELS) as AdDevice[]).map((d) => (
                  <option key={d} value={d}>
                    {DEVICE_LABELS[d]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="ad-form-row">
            {form.format === 'banner' && (
              <>
                <label>
                  Width (px)
                  <input type="number" min={1} max={2000} value={form.width ?? ''} onChange={(e) => set('width', e.target.value ? Number(e.target.value) : null)} required />
                </label>
                <label>
                  Height (px)
                  <input type="number" min={1} max={2000} value={form.height ?? ''} onChange={(e) => set('height', e.target.value ? Number(e.target.value) : null)} required />
                </label>
              </>
            )}
            <label>
              Order (several in one place: smaller first)
              <input type="number" value={form.sort} onChange={(e) => set('sort', Number(e.target.value) || 0)} />
            </label>
          </div>

          <label className="bulk-check">
            <input type="checkbox" checked={form.enabled} onChange={(e) => set('enabled', e.target.checked)} />
            On (shown to visitors)
          </label>

          {canPreview && form.code.trim() && (
            <div>
              <button type="button" className="btn btn-small btn-ghost" onClick={() => setPreview((p) => !p)}>
                {preview ? 'Hide preview' : 'Preview'}
              </button>
              {preview && (
                <div className="ad-preview">
                  {/* In a closed frame: the ad's code never runs inside the admin page */}
                  <BannerFrame code={form.code} width={form.format === 'banner' ? form.width! : 600} height={form.format === 'banner' ? form.height! : 300} />
                </div>
              )}
            </div>
          )}

          <div className="list-controls">
            <button className="btn" type="submit" disabled={busy}>
              {busy ? 'Saving…' : 'Save'}
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => setEditing(null)} disabled={busy}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {!loaded && !error && <p className="muted-line">Loading ads…</p>}
      {loaded && ads.length === 0 && editing === null && <p className="muted-line">No ad units yet. Add one with "Add ad unit".</p>}

      {sorted.length > 0 && (
        <>
          <p className="muted-line">
            {ads.length} {ads.length === 1 ? 'unit' : 'units'}, {onCount} on
          </p>
          <div className="base-table-wrap">
            <table className="base-table ad-table">
              <thead>
                <tr>
                  <th>Ad unit</th>
                  <th>Kind</th>
                  <th>Where</th>
                  <th>Devices</th>
                  <th>Status</th>
                  <th className="col-actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((ad) => (
                  <tr key={ad.id} className={ad.enabled ? undefined : 'row-hidden'}>
                    <td>
                      {ad.name}
                      <div className="row-sub">#{ad.id}</div>
                    </td>
                    <td className="nowrap">
                      {FORMAT_LABELS[ad.format]}
                      {ad.width && ad.height ? ` ${ad.width}x${ad.height}` : ''}
                    </td>
                    <td>{PLACEMENT_LABELS[ad.placement]}</td>
                    <td className="nowrap">{DEVICE_LABELS[ad.device]}</td>
                    <td>
                      <button
                        type="button"
                        className={ad.enabled ? 'badge confirmed ad-toggle' : 'badge ad-toggle'}
                        title={ad.enabled ? 'Click to turn off' : 'Click to turn on'}
                        onClick={() => toggle(ad)}
                      >
                        {ad.enabled ? 'Active' : 'Off'}
                      </button>
                    </td>
                    <td className="col-actions nowrap">
                      <button className="btn btn-small btn-ghost" onClick={() => openForm(ad)}>
                        Edit
                      </button>
                      <button className="btn btn-small btn-danger" onClick={() => remove(ad)}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
