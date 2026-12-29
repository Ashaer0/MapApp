import { useEffect, useMemo, useRef, useState } from 'react'
import { deleteEvent, fetchAdminEvents, fetchEventTypes, updateEventStatus } from '../api/admin'
import { fetchCountries } from '../api/countries'
import { getErrorMessage, isUnauthorized } from '../api/client'
import EventCardForm from './EventCardForm'
import EventEditor from './admin/EventEditor'
import { ago } from './admin/place'
import type { AdminEvent, EventStatus, EventType } from '../types'

interface Props {
  onLoggedOut: () => void
  onUnverifiedCount?: (count: number) => void // for the number on the Events item of the menu
  onReview?: () => void // opens the review queue
  open?: number | 'new' | null // an event to open when the tab opens (from the dashboard or the quick search)
}

const PAGE_SIZE = 50 // rows per page
const ADMIN_LIMIT = 2000 // the backend sends at most this many (newest first)
const DAY_MS = 24 * 60 * 60 * 1000

type StatusFilter = EventStatus | 'all'
const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'unverified', label: 'To review' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'false', label: 'False' },
  { value: 'all', label: 'All' },
]
const STATUS_LABEL: Record<EventStatus, string> = { unverified: 'To review', confirmed: 'Confirmed', false: 'False' }

// "When" filter: how many days back (0 = any time)
const PERIODS = [
  { days: 0, label: 'Any time' },
  { days: 1, label: 'Last 24 hours' },
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
]

// The Events screen: a table of events with filters, 50 per page, and the event form beside it.
// Keys: J / K move between rows, Enter opens one, X ticks it, N starts a new event.
export default function EventList({ onLoggedOut, onUnverifiedCount, onReview, open }: Props) {
  const [events, setEvents] = useState<AdminEvent[]>([])
  const [types, setTypes] = useState<EventType[]>([])
  const [loaded, setLoaded] = useState(false)
  const [countryNames, setCountryNames] = useState<Record<string, string>>({}) // 'IR' → 'Iran'
  const [editing, setEditing] = useState<number | 'new' | null>(open ?? null) // the event in the form
  const [carding, setCarding] = useState<AdminEvent | null>(null) // the event whose Card form is open

  // Filters
  const [status, setStatus] = useState<StatusFilter>('unverified')
  const [country, setCountry] = useState('') // '' = every country
  const [type, setType] = useState('') // '' = every type
  const [days, setDays] = useState(0)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [cursor, setCursor] = useState(0) // the row J / K are on, on this page

  const [selected, setSelected] = useState<Set<number>>(new Set()) // ticked rows
  const [busy, setBusy] = useState(false) // a change is being saved: buttons wait
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const [now] = useState(() => Date.now()) // "last 24 hours" counts from when the screen opened

  // Expired login → back to login. Anything else → show the message.
  function handleError(err: unknown) {
    if (isUnauthorized(err)) onLoggedOut()
    else setError(getErrorMessage(err))
  }

  // All events (every status): the filters work here, so switching them needs no new request
  async function load() {
    try {
      setEvents(await fetchAdminEvents())
      setLoaded(true)
    } catch (err) {
      handleError(err)
    }
  }

  useEffect(() => {
    load()
    fetchEventTypes()
      .then(setTypes)
      .catch(() => setError('Could not load the event types'))
    fetchCountries()
      .then((list) => setCountryNames(Object.fromEntries(list.map((c) => [c.code, c.name_en]))))
      .catch(() => {}) // without names we just show the codes
  }, [])

  // The number on the Events menu item follows the list
  const unverified = events.filter((e) => e.status === 'unverified').length
  useEffect(() => {
    if (loaded) onUnverifiedCount?.(unverified)
  }, [unverified, loaded])

  // A new filter starts on page 1 with nothing ticked, so you never change rows you can't see
  useEffect(() => {
    setPage(0)
    setCursor(0)
    setSelected(new Set())
    setMessage('') // "3 events marked confirmed" belonged to the old view
  }, [status, country, type, days, search])

  const nameOf = (code: string | null) => (code ? (countryNames[code] ?? code) : '—')

  // ---------- Filtering ----------

  const term = search.trim().toLowerCase()
  const shown = useMemo(() => {
    return events.filter(
      (e) =>
        (status === 'all' || e.status === status) &&
        (country === '' || e.country_code === country) &&
        (type === '' || e.type_name === type) &&
        (days === 0 || now - new Date(e.occurred_at).getTime() <= days * DAY_MS) &&
        (term === '' || e.title.toLowerCase().includes(term) || nameOf(e.country_code).toLowerCase().includes(term)),
    )
  }, [events, status, country, type, days, term, countryNames, now])

  // The choices in the dropdowns come from the events themselves
  const countries = [...new Set(events.map((e) => e.country_code).filter((c): c is string => c !== null))].sort((a, b) =>
    nameOf(a).localeCompare(nameOf(b)),
  )
  const typeNames = [...new Set(events.map((e) => e.type_name))].sort()
  const countOf = (s: StatusFilter) => (s === 'all' ? events.length : events.filter((e) => e.status === s).length)

  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount - 1) // after deleting, the last page may be gone
  const rows = shown.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)
  const allTicked = rows.length > 0 && rows.every((e) => selected.has(e.id))
  const filtered = country !== '' || type !== '' || days !== 0 || term !== ''
  const editingEvent = typeof editing === 'number' ? (events.find((e) => e.id === editing) ?? null) : null

  // The next event after the open one, in the list as it is shown ("Save & next")
  function nextAfter(id: number): AdminEvent | null {
    const i = shown.findIndex((e) => e.id === id)
    return i >= 0 ? (shown[i + 1] ?? null) : null
  }

  // ---------- Changing events ----------

  // One request per event (the backend changes one at a time). Stops at the first error.
  async function setStatusOf(ids: number[], next: EventStatus) {
    setError('')
    setMessage('')
    setBusy(true)
    let done = 0
    try {
      for (const id of ids) {
        await updateEventStatus(id, next)
        done++
      }
    } catch (err) {
      handleError(err)
    } finally {
      // Update the rows that changed, without reloading everything
      const changed = new Set(ids.slice(0, done))
      setEvents((list) => list.map((e) => (changed.has(e.id) ? { ...e, status: next } : e)))
      setSelected(new Set())
      if (done > 0) setMessage(`${done} ${done === 1 ? 'event' : 'events'} marked ${STATUS_LABEL[next].toLowerCase()}.`)
      setBusy(false)
    }
  }

  async function remove(ids: number[]) {
    const label = ids.length === 1 ? 'this event' : `${ids.length} events`
    if (!window.confirm(`Delete ${label}? This can't be undone.`)) return
    setError('')
    setMessage('')
    setBusy(true)
    let done = 0
    try {
      for (const id of ids) {
        await deleteEvent(id)
        done++
      }
    } catch (err) {
      handleError(err)
    } finally {
      const gone = new Set(ids.slice(0, done))
      setEvents((list) => list.filter((e) => !gone.has(e.id)))
      setSelected(new Set())
      if (typeof editing === 'number' && gone.has(editing)) setEditing(null)
      if (done > 0) setMessage(`${done} ${done === 1 ? 'event' : 'events'} deleted.`)
      setBusy(false)
    }
  }

  function toggleRow(id: number) {
    setSelected((old) => {
      const next = new Set(old)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // ---------- Keys: J / K / Enter / X / N, and / to search ----------
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement
      if (el.closest('input, textarea, select, [contenteditable="true"]') || e.ctrlKey || e.metaKey || e.altKey) return
      if (carding || document.querySelector('.cmdk-back, .amodal-back')) return
      const k = e.key.toLowerCase()
      if (k === 'j' || e.key === 'ArrowDown') {
        e.preventDefault()
        setCursor((c) => Math.min(c + 1, rows.length - 1))
      } else if (k === 'k' || e.key === 'ArrowUp') {
        e.preventDefault()
        setCursor((c) => Math.max(c - 1, 0))
      } else if (e.key === 'Enter' && rows[cursor] && !el.closest('button, a')) {
        e.preventDefault() // or the same Enter reaches the form's title box and saves it at once
        setEditing(rows[cursor].id)
      } else if (k === 'x' && rows[cursor]) {
        toggleRow(rows[cursor].id)
      } else if (k === 'n') {
        e.preventDefault()
        setEditing('new')
      } else if (e.key === '/') {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Keep the row under the cursor in view
  useEffect(() => {
    document.querySelector('table.atable tr.focus')?.scrollIntoView({ block: 'nearest' })
  }, [cursor])

  // ---------- The Card form (photo, source…) of one event ----------

  if (carding) {
    return (
      <div className="adm-screen" style={{ alignItems: 'center' }}>
        <EventCardForm
          event={carding}
          onLoggedOut={onLoggedOut}
          onCancel={() => setCarding(null)}
          onSaved={(card) => {
            // Update its row without reloading everything
            setEvents((list) => list.map((e) => (e.id === carding.id ? { ...e, ...card, checked: true } : e)))
            setMessage(`Card saved: "${card.title}".`)
            setCarding(null)
          }}
          onDeleted={(now) => {
            setEvents((list) =>
              list.map((e) => (e.id === carding.id ? { ...e, ...now, image_id: null, source: null, checked: false } : e)),
            )
            setMessage('Card deleted.')
            setCarding(null)
          }}
        />
      </div>
    )
  }

  return (
    <div className="ev-wrap">
      <div className="ev-main">
        <div className="adm-screen">
          <header className="adm-head">
            <h1>Events</h1>
            {unverified > 0 && onReview && (
              <button type="button" className="abtn" onClick={onReview}>
                Review {unverified} one by one
              </button>
            )}
            <button type="button" className="abtn primary" onClick={() => setEditing('new')} title="N">
              + New event <span className="kbd">N</span>
            </button>
          </header>

          {/* Status: one tab each, with how many */}
          <div className="ev-tabs" role="tablist" aria-label="Status">
            {STATUS_FILTERS.map((s) => (
              <button key={s.value} type="button" role="tab" aria-selected={status === s.value} className="ev-tab" onClick={() => setStatus(s.value)}>
                {s.label} <span className={s.value === 'unverified' && countOf(s.value) > 0 ? 'n hot' : 'n'}>{countOf(s.value)}</span>
              </button>
            ))}
          </div>

          <div className="ev-filters">
            <label className="ev-search">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
              <input ref={searchRef} type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search titles and countries" aria-label="Search events" />
              <span className="kbd">/</span>
            </label>
            <select value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Country">
              <option value="">All countries</option>
              {countries.map((c) => (
                <option key={c} value={c}>
                  {nameOf(c)}
                </option>
              ))}
            </select>
            <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Type">
              <option value="">All types</option>
              {typeNames.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="When">
              {PERIODS.map((p) => (
                <option key={p.days} value={p.days}>
                  {p.label}
                </option>
              ))}
            </select>
            {filtered && (
              <button
                type="button"
                className="abtn small"
                onClick={() => {
                  setCountry('')
                  setType('')
                  setDays(0)
                  setSearch('')
                }}
              >
                Clear filters
              </button>
            )}
          </div>

          {error && (
            <p className="adm-note bad" role="alert" style={{ margin: 0 }}>
              {error}
            </p>
          )}
          {message && (
            <p className="adm-note ok" role="status" style={{ margin: 0 }}>
              {message}
            </p>
          )}

          {/* Ticked rows: change them all at once */}
          {selected.size > 0 && (
            <div className="ev-bulk">
              <span className="grow">{selected.size} selected</span>
              <button className="abtn small ok" disabled={busy} onClick={() => setStatusOf([...selected], 'confirmed')}>
                Confirm
              </button>
              <button className="abtn small" disabled={busy} onClick={() => setStatusOf([...selected], 'false')}>
                Mark false
              </button>
              <button className="abtn small" disabled={busy} onClick={() => remove([...selected])}>
                {busy ? 'Saving…' : 'Delete'}
              </button>
              <button className="abtn small" disabled={busy} onClick={() => setSelected(new Set())}>
                Clear
              </button>
            </div>
          )}

          <div className="adm-card">
            {!loaded && !error && <p className="adm-empty">Loading events…</p>}
            {loaded && shown.length === 0 && (
              <p className="adm-empty">
                {status === 'unverified' && !filtered ? 'Nothing to review: every event has been checked.' : 'No events match these filters.'}
              </p>
            )}

            {rows.length > 0 && (
              <>
                <table className="atable">
                  <thead>
                    <tr>
                      <th scope="col" className="c-check">
                        <input
                          type="checkbox"
                          checked={allTicked}
                          aria-label="Select this page"
                          onChange={() =>
                            setSelected((old) => {
                              const next = new Set(old)
                              rows.forEach((e) => (allTicked ? next.delete(e.id) : next.add(e.id)))
                              return next
                            })
                          }
                        />
                      </th>
                      <th scope="col" style={{ width: '52%' }}>
                        Event
                      </th>
                      <th scope="col">Type</th>
                      <th scope="col">Happened</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((e, i) => {
                      const cls = [editing === e.id ? 'open' : '', i === cursor ? 'focus' : ''].join(' ').trim()
                      return (
                        <tr
                          key={e.id}
                          className={cls || undefined}
                          onClick={(ev) => {
                            if ((ev.target as HTMLElement).closest('input, a, button')) return
                            setCursor(i)
                            setEditing(e.id)
                          }}
                        >
                          <td className="c-check">
                            <input type="checkbox" checked={selected.has(e.id)} onChange={() => toggleRow(e.id)} aria-label={`Select ${e.title}`} />
                          </td>
                          <td>
                            <div className="title" dir="auto">
                              {e.title}
                            </div>
                            <div className="sub">
                              {nameOf(e.country_code)} · by {e.created_by_username}
                              {e.checked && ` · ${e.image_id !== null ? 'card + photo' : 'card'}`}
                            </div>
                          </td>
                          <td className="nowrap">
                            <span className="type-dot" style={{ background: e.type_color ?? '#8b95a3' }} />
                            {e.type_name}
                          </td>
                          <td className="nowrap" title={new Date(e.occurred_at).toLocaleString('en-GB')}>
                            {ago(e.occurred_at)}
                          </td>
                          <td>
                            <span className={`pill ${e.status}`}>{STATUS_LABEL[e.status]}</span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>

                {pageCount > 1 && (
                  <div className="ev-pager">
                    <span>
                      {safePage * PAGE_SIZE + 1}–{Math.min((safePage + 1) * PAGE_SIZE, shown.length)} of {shown.length}
                    </span>
                    <button className="abtn small" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>
                      Previous
                    </button>
                    <button className="abtn small" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)}>
                      Next
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          <p className="ev-help">
            <span>
              <span className="kbd">J</span> <span className="kbd">K</span> move between rows
            </span>
            <span>
              <span className="kbd">Enter</span> opens one
            </span>
            <span>
              <span className="kbd">X</span> selects
            </span>
            <span>
              <span className="kbd">N</span> new event
            </span>
            <span>
              <span className="kbd">/</span> search
            </span>
          </p>
          {events.length >= ADMIN_LIMIT && <p className="ev-help">Only the newest {ADMIN_LIMIT} events are listed.</p>}
        </div>
      </div>

      {editing !== null && (editing === 'new' || editingEvent) && (
        <EventEditor
          event={editingEvent}
          types={types}
          events={events}
          countryName={nameOf}
          hasNext={editingEvent ? nextAfter(editingEvent.id) !== null : false}
          onLoggedOut={onLoggedOut}
          onClose={() => setEditing(null)}
          onOpen={(e) => setEditing(e.id)}
          onCard={(e) => setCarding(e)}
          onDelete={(e) => remove([e.id])}
          onSaved={(saved, next) => {
            const known = events.some((e) => e.id === saved.id)
            const after = known ? nextAfter(saved.id) : null
            setEvents((list) => (known ? list.map((e) => (e.id === saved.id ? saved : e)) : [saved, ...list]))
            setMessage(known ? `Saved "${saved.title}".` : `Event #${saved.id} added.`)
            setError('')
            if (!known) {
              if (!next) setEditing(saved.id)
              // "Save & add another" keeps the empty form open
            } else if (next && after) {
              setEditing(after.id)
            }
          }}
        />
      )}
    </div>
  )
}
