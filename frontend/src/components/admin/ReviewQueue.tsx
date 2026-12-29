// ReviewQueue.tsx: The events waiting for review, one at a time, with the map beside them.
// Keys: C confirms, F marks false, E opens it in the form, J skips, Z undoes the last decision.
import { useEffect, useMemo, useRef, useState } from 'react'
import { fetchAdminEvents, updateEventStatus } from '../../api/admin'
import { fetchCountries } from '../../api/countries'
import { getErrorMessage, isUnauthorized } from '../../api/client'
import type { AdminEvent, EventStatus } from '../../types'
import PickMap, { type Dot } from './PickMap'
import { ago, kmBetween } from './place'

interface Props {
  onLoggedOut: () => void
  onEdit: (id: number) => void // opens the event in the Events screen
  onBack: () => void
  onUnverifiedCount?: (count: number) => void
}

const NEAR_KM = 5
const NEAR_MS = 24 * 60 * 60 * 1000

interface Decision {
  id: number
  title: string
  status: EventStatus
}

export default function ReviewQueue({ onLoggedOut, onEdit, onBack, onUnverifiedCount }: Props) {
  const [events, setEvents] = useState<AdminEvent[]>([])
  const [loaded, setLoaded] = useState(false)
  const [countryNames, setCountryNames] = useState<Record<string, string>>({})
  const [queue, setQueue] = useState<number[]>([]) // ids still to decide, in order (oldest first)
  const [total, setTotal] = useState(0) // how many were waiting when the queue started (+ any put back)
  const [last, setLast] = useState<Decision | null>(null) // for Undo
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  function handleError(err: unknown) {
    if (isUnauthorized(err)) onLoggedOut()
    else setError(getErrorMessage(err))
  }

  useEffect(() => {
    fetchAdminEvents()
      .then((list) => {
        setEvents(list)
        // Oldest first: the ones that waited longest are decided first
        const waiting = list
          .filter((e) => e.status === 'unverified')
          .sort((a, b) => new Date(a.occurred_at).getTime() - new Date(b.occurred_at).getTime())
          .map((e) => e.id)
        setQueue(waiting)
        setTotal(waiting.length)
        setLoaded(true)
      })
      .catch(handleError)
    fetchCountries()
      .then((list) => setCountryNames(Object.fromEntries(list.map((c) => [c.code, c.name_en]))))
      .catch(() => {})
    return () => window.clearTimeout(toastTimer.current)
  }, [])

  const byId = useMemo(() => new Map(events.map((e) => [e.id, e])), [events])
  const current = queue.length ? (byId.get(queue[0]) ?? null) : null
  const nameOf = (code: string | null) => (code ? (countryNames[code] ?? code) : '—')

  const unverified = events.filter((e) => e.status === 'unverified').length
  useEffect(() => {
    if (loaded) onUnverifiedCount?.(unverified)
  }, [unverified, loaded])

  // Other events near this one (5 km, a day either side): to spot a repeat or a confirmation
  const near = useMemo(() => {
    if (!current) return []
    const t = new Date(current.occurred_at).getTime()
    return events
      .filter((e) => e.id !== current.id && e.status !== 'false')
      .map((e) => ({ e, km: kmBetween(current, e), dt: Math.abs(new Date(e.occurred_at).getTime() - t) }))
      .filter((x) => x.km <= NEAR_KM && x.dt <= NEAR_MS)
      .sort((a, b) => a.km - b.km)
  }, [current, events])
  const dots: Dot[] = near.map(({ e }) => ({ lat: e.lat, lng: e.lng, color: e.type_color ?? '#5b6670', title: e.title }))

  async function decide(status: EventStatus) {
    if (!current || busy) return
    setBusy(true)
    setError('')
    try {
      await updateEventStatus(current.id, status)
      setEvents((list) => list.map((e) => (e.id === current.id ? { ...e, status } : e)))
      setQueue((q) => q.slice(1))
      setLast({ id: current.id, title: current.title, status })
      window.clearTimeout(toastTimer.current)
      toastTimer.current = window.setTimeout(() => setLast(null), 8000)
    } catch (err) {
      handleError(err)
    } finally {
      setBusy(false)
    }
  }

  // Undo: back to "to review" and to the front of the queue
  async function undo() {
    if (!last || busy) return
    setBusy(true)
    try {
      await updateEventStatus(last.id, 'unverified')
      setEvents((list) => list.map((e) => (e.id === last.id ? { ...e, status: 'unverified' } : e)))
      setQueue((q) => [last.id, ...q])
      setLast(null)
    } catch (err) {
      handleError(err)
    } finally {
      setBusy(false)
    }
  }

  // Skip: to the end of the queue
  function skip() {
    setQueue((q) => (q.length > 1 ? [...q.slice(1), q[0]] : q))
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.target as HTMLElement).closest('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return
      if (document.querySelector('.cmdk-back')) return
      const k = e.key.toLowerCase()
      if (k === 'c') decide('confirmed')
      else if (k === 'f') decide('false')
      else if (k === 'e' && current) onEdit(current.id)
      else if (k === 'j') skip()
      else if (k === 'z') undo()
      else if (e.key === 'Escape') onBack()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const done = total - queue.length
  const pct = total ? Math.round((done / total) * 100) : 100

  return (
    <div className="rv">
      <header className="rv-top">
        <button type="button" className="abtn small" onClick={onBack}>
          ← Events
        </button>
        <h1>Review queue</h1>
        <div className="rv-progress" aria-live="polite">
          <div className="track" aria-hidden="true">
            <div className="fill" style={{ width: `${pct}%` }} />
          </div>
          {loaded && (total ? `${done} of ${total} done` : 'Nothing waiting')}
        </div>
        <span className="ev-help">
          <span>
            <span className="kbd">C</span> confirm
          </span>
          <span>
            <span className="kbd">F</span> false
          </span>
          <span>
            <span className="kbd">E</span> edit
          </span>
          <span>
            <span className="kbd">J</span> skip
          </span>
          <span>
            <span className="kbd">Z</span> undo
          </span>
        </span>
      </header>

      {!loaded && !error && <p className="adm-empty">Loading…</p>}
      {error && (
        <p className="adm-note bad" role="alert" style={{ margin: 16 }}>
          {error}
        </p>
      )}

      {loaded && !current && (
        <div className="adm-screen" style={{ alignItems: 'center', textAlign: 'center', paddingTop: 80 }}>
          <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#e6f4ec', display: 'grid', placeItems: 'center' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1f7a4f" strokeWidth="2.5" aria-hidden="true">
              <path d="M5 12l5 5 9-10" />
            </svg>
          </div>
          <h2 style={{ margin: 0 }}>All caught up</h2>
          <p style={{ margin: 0, color: 'var(--muted)' }}>{total ? `You went through ${total} ${total === 1 ? 'event' : 'events'}.` : 'No event is waiting for review.'}</p>
          <button type="button" className="abtn" onClick={onBack}>
            Back to events
          </button>
        </div>
      )}

      {current && (
        <div className="rv-body">
          <div className="rv-map">
            <PickMap point={current} dots={dots} zoom={10} pinColor={current.type_color ?? '#c8102e'} className="rv-mapbox" radiusKm={NEAR_KM} />
            <div className="rv-map-tags">
              <span>
                {near.length === 0 ? 'No other event within 5 km in a day' : `${near.length} other ${near.length === 1 ? 'event' : 'events'} within 5 km in a day`}
              </span>
            </div>
          </div>

          <section className="rv-side" aria-live="polite">
            <div className="rv-meta">
              <span className="pill unverified">To review</span>
              <span>
                <span className="type-dot" style={{ background: current.type_color ?? '#8b95a3' }} />
                {current.type_name}
              </span>
              <span>· #{current.id}</span>
            </div>
            <h2 dir="auto">{current.title}</h2>
            <dl className="rv-facts">
              <dt>Happened</dt>
              <dd>
                {new Date(current.occurred_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {ago(current.occurred_at)}
              </dd>
              <dt>Where</dt>
              <dd>
                {nameOf(current.country_code)} · {current.lat.toFixed(4)}, {current.lng.toFixed(4)}
              </dd>
              <dt>Added by</dt>
              <dd>{current.created_by_username}</dd>
              {current.source && (
                <>
                  <dt>Source</dt>
                  <dd style={{ overflowWrap: 'anywhere' }}>
                    {/^https?:\/\//.test(current.source) ? (
                      <a href={current.source} target="_blank" rel="noreferrer">
                        {current.source}
                      </a>
                    ) : (
                      current.source
                    )}
                  </dd>
                </>
              )}
            </dl>
            {current.description && (
              <blockquote className="rv-quote" dir="auto">
                {current.description}
              </blockquote>
            )}

            <div className="rv-actions">
              <button type="button" className="abtn ok" disabled={busy} onClick={() => decide('confirmed')}>
                Confirm <span className="kbd">C</span>
              </button>
              <button type="button" className="abtn" disabled={busy} onClick={() => decide('false')}>
                Mark false <span className="kbd">F</span>
              </button>
              <button type="button" className="abtn" disabled={busy} onClick={() => onEdit(current.id)}>
                Edit first <span className="kbd">E</span>
              </button>
              <button type="button" className="abtn" disabled={busy || queue.length < 2} onClick={skip}>
                Skip <span className="kbd">J</span>
              </button>
            </div>

            {near.length > 0 && (
              <div>
                <h3 style={{ margin: '4px 0 6px', fontSize: 13 }}>Nearby</h3>
                <ul className="rv-next">
                  {near.slice(0, 5).map(({ e, km }) => (
                    <li key={e.id} title={e.title}>
                      <span className="type-dot" style={{ background: e.type_color ?? '#8b95a3' }} />
                      {e.title} · {km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`} · {e.status === 'unverified' ? 'to review' : e.status}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {queue.length > 1 && (
              <div>
                <h3 style={{ margin: '4px 0 6px', fontSize: 13 }}>Next up</h3>
                <ul className="rv-next">
                  {queue.slice(1, 4).map((id) => {
                    const e = byId.get(id)
                    return e ? (
                      <li key={id} title={e.title}>
                        {e.title}
                      </li>
                    ) : null
                  })}
                </ul>
              </div>
            )}
          </section>
        </div>
      )}

      {last && (
        <div className="rv-toast" role="status">
          <span>
            {last.status === 'confirmed' ? 'Confirmed' : 'Marked false'}: "{last.title.length > 40 ? `${last.title.slice(0, 40)}…` : last.title}"
          </span>
          <button type="button" onClick={undo} disabled={busy}>
            Undo <span className="kbd">Z</span>
          </button>
        </div>
      )}
    </div>
  )
}
