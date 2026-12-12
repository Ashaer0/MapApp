import { useEffect, useState } from 'react'
import { getErrorMessage, isUnauthorized } from '../api/client'
import { deleteStory, fetchAdminStories, fetchAdminStory } from '../api/history'
import type { HistoryEvent, HistoryStatus, HistorySummary } from '../types'
import HistoryForm from './HistoryForm'

interface Props {
  onLoggedOut: () => void
}

type Show = HistoryStatus | 'all'
const SHOW_TABS: { value: Show; label: string }[] = [
  { value: 'published', label: 'Published' },
  { value: 'draft', label: 'Drafts' },
  { value: 'all', label: 'All' },
]

// "3 Jan 2026" from "2026-01-03T09:00"
function storyDate(time: string): string {
  const [y, m, d] = time.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

// The History tab: the list of stories, and the form to write or edit one (it opens in place of the list).
export default function HistoryAdmin({ onLoggedOut }: Props) {
  const [stories, setStories] = useState<HistorySummary[]>([])
  const [loaded, setLoaded] = useState(false)

  // undefined = the list is shown, null = a new story, a HistoryEvent = editing it
  const [editing, setEditing] = useState<HistoryEvent | null | undefined>(undefined)
  const [dirty, setDirty] = useState(false)

  const [show, setShow] = useState<Show>('all')
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function handleError(err: unknown) {
    if (isUnauthorized(err)) onLoggedOut()
    else setError(getErrorMessage(err))
  }

  function load() {
    fetchAdminStories()
      .then((list) => {
        setStories(list)
        setLoaded(true)
      })
      .catch(handleError)
  }

  useEffect(load, [])

  // The list has no steps or movers, so the whole story is loaded first
  async function openStory(id: number) {
    setError('')
    setBusy(true)
    try {
      setEditing(await fetchAdminStory(id))
      setDirty(false)
    } catch (err) {
      handleError(err)
    } finally {
      setBusy(false)
    }
  }

  async function remove(s: HistorySummary) {
    if (!window.confirm(`Delete "${s.title}" with all its steps and movers? This can't be undone.`)) return
    setError('')
    setBusy(true)
    try {
      await deleteStory(s.id)
      setStories((list) => list.filter((x) => x.id !== s.id))
    } catch (err) {
      handleError(err)
    } finally {
      setBusy(false)
    }
  }

  // ---------- The form ----------

  if (editing !== undefined) {
    return (
      <div className="stack">
        <div className="card wide back-row">
          <button
            type="button"
            className="btn btn-small btn-ghost"
            onClick={() => {
              if (dirty && !window.confirm('You have unsaved changes. Leave without saving?')) return
              setEditing(undefined)
              setDirty(false)
              load()
            }}
          >
            ← Back to history
          </button>
        </div>
        <HistoryForm key={editing?.id ?? 'new'} story={editing} onDirtyChange={setDirty} onLoggedOut={onLoggedOut} />
      </div>
    )
  }

  // ---------- The list ----------

  const term = search.trim().toLowerCase()
  const shown = stories.filter((s) => (show === 'all' || s.status === show) && (term === '' || s.title.toLowerCase().includes(term)))
  const countOf = (s: Show) => (s === 'all' ? stories.length : stories.filter((x) => x.status === s).length)

  return (
    <div className="card wide">
      <div className="list-header">
        <h2>History</h2>
        <div className="list-controls">
          <button
            className="btn btn-small"
            onClick={() => {
              setEditing(null)
              setDirty(false)
            }}
          >
            New story
          </button>
        </div>
      </div>
      <p className="hint">Past events told step by step on the map, with a timeline. Drafts are only visible here.</p>

      <div className="status-tabs" role="tablist" aria-label="Status">
        {SHOW_TABS.map((s) => (
          <button
            key={s.value}
            type="button"
            role="tab"
            aria-selected={show === s.value}
            className={show === s.value ? 'status-tab active' : 'status-tab'}
            onClick={() => setShow(s.value)}
          >
            {s.label} <span className="status-count">{countOf(s.value)}</span>
          </button>
        ))}
      </div>

      <div className="filter-bar">
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search titles" />
      </div>

      {error && <p className="error">{error}</p>}
      {!loaded && !error && <p className="muted-line">Loading stories…</p>}
      {loaded && stories.length === 0 && <p className="muted-line">No stories yet. Click "New story" to write the first one.</p>}
      {loaded && stories.length > 0 && shown.length === 0 && <p className="muted-line">No story matches.</p>}

      {shown.length > 0 && (
        <div className="base-table-wrap">
          <table className="base-table article-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Country</th>
                <th>Date of the event</th>
                <th className="col-actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((s) => (
                <tr key={s.id} className={s.status === 'draft' ? 'row-hidden' : undefined}>
                  <td>
                    <div dir="auto">{s.title}</div>
                    <div className="row-sub">
                      {s.status === 'draft' && <span className="pill-muted no-gap">Draft</span>}
                      {s.language === 'ar' ? 'Arabic' : 'English'}
                    </div>
                  </td>
                  <td className="muted">{s.country_name ?? s.country_code}</td>
                  <td className="muted">{storyDate(s.starts_at)}</td>
                  <td className="col-actions">
                    <button className="btn btn-small btn-ghost" disabled={busy} onClick={() => openStory(s.id)}>
                      Edit
                    </button>
                    <button className="btn btn-small btn-danger" disabled={busy} onClick={() => remove(s)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}