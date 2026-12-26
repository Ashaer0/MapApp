import { useEffect, useState, type FormEvent } from 'react'
import {
  changePassword, deleteMap, errorText, fetchGallery, fetchMe, fetchMyMaps, fetchProfile, isLoggedOut, logout, mapLink, saveLogin, updateMe,
  type MapSummary, type Me, type PublicMapper,
} from './api'
import Preview from './Preview'
import { navigate, onLink } from './router'

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

// One map's card in a list. mine = the maker's own list (status, edit, delete…)
function MapCard({ m, mine, onDelete }: { m: MapSummary; mine?: boolean; onDelete?: () => void }) {
  const [copied, setCopied] = useState(false)
  const status = m.hidden_by_admin ? 'Taken down' : m.visibility === 'public' ? 'Public' : m.visibility === 'unlisted' ? 'Link only' : 'Draft'
  const open = mine ? `/community/studio/${m.id}` : `/m/${m.slug}`
  return (
    <article className="cm-map-card">
      <a href={open} onClick={onLink} className="cm-map-card-pic">
        <Preview data={m.preview} />
      </a>
      <div className="cm-map-card-body">
        <a href={open} onClick={onLink} className="cm-map-card-title" dir="auto">
          {m.title}
        </a>
        <div className="cm-muted cm-small">
          {mine ? (
            <span className={`cm-status cm-status-${m.hidden_by_admin ? 'down' : m.visibility}`}>{status}</span>
          ) : (
            <a href={`/u/${m.username}`} onClick={onLink}>
              {m.display_name || m.username}
            </a>
          )}{' '}
          · {m.shape_count} shapes · {m.views} views · {date(mine ? m.updated_at : m.published_at)}
        </div>
        {mine && (
          <div className="cm-card-actions">
            <a className="cm-btn cm-btn-small" href={`/community/studio/${m.id}`} onClick={onLink}>
              Edit
            </a>
            {m.visibility !== 'draft' && !m.hidden_by_admin && (
              <>
                <a className="cm-btn cm-btn-small" href={`/m/${m.slug}`} onClick={onLink}>
                  View
                </a>
                <button
                  type="button"
                  className="cm-btn cm-btn-small"
                  onClick={() => navigator.clipboard.writeText(mapLink(m.slug)).then(() => setCopied(true))}
                >
                  {copied ? 'Copied ✓' : 'Copy link'}
                </button>
              </>
            )}
            <button type="button" className="cm-btn cm-btn-small cm-btn-danger" onClick={onDelete}>
              Delete
            </button>
          </div>
        )}
        {mine && m.hidden_by_admin && <p className="cm-error cm-small">An admin took this map down: only you can see it.</p>}
      </div>
    </article>
  )
}

export function GalleryPage() {
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<'new' | 'popular'>('new')
  const [maps, setMaps] = useState<MapSummary[]>([])
  const [page, setPage] = useState(1)
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    fetchGallery(search, sort, page)
      .then((list) => {
        if (!alive) return
        setMaps((old) => (page === 1 ? list : [...old, ...list]))
        setMore(list.length === 24)
        setLoading(false)
      })
      .catch((err) => alive && (setError(errorText(err)), setLoading(false)))
    return () => {
      alive = false
    }
  }, [search, sort, page])

  function submit(e: FormEvent) {
    e.preventDefault()
    setLoading(true)
    setPage(1)
    setSearch(q.trim())
  }

  return (
    <main className="cm-page">
      <section className="cm-hero">
        <h1>Maps by the community</h1>
        <p className="cm-muted">Frontlines, battles, history and more, drawn by map makers. Make your own and share it with a link.</p>
      </section>
      <div className="cm-toolbar">
        <form onSubmit={submit} className="cm-search">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search maps or map makers" />
          <button className="cm-btn">Search</button>
        </form>
        <div className="cm-tabs">
          {(['new', 'popular'] as const).map((s) => (
            <button
              key={s}
              type="button"
              className={sort === s ? 'cm-tab active' : 'cm-tab'}
              onClick={() => {
                setLoading(true)
                setPage(1)
                setSort(s)
              }}
            >
              {s === 'new' ? 'Newest' : 'Most viewed'}
            </button>
          ))}
        </div>
      </div>
      {error && <p className="cm-error">{error}</p>}
      {!loading && maps.length === 0 && !error && (
        <p className="cm-empty">{search ? 'No map matches your search.' : 'No public maps yet. Be the first!'}</p>
      )}
      <div className="cm-grid">
        {maps.map((m) => (
          <MapCard key={m.id} m={m} />
        ))}
      </div>
      {more && (
        <button type="button" className="cm-btn cm-more" onClick={() => setPage((p) => p + 1)}>
          Show more
        </button>
      )}
    </main>
  )
}

export function StudioPage() {
  const [maps, setMaps] = useState<MapSummary[] | null>(null)
  const [error, setError] = useState('')
  const welcome = new URLSearchParams(window.location.search).has('welcome')

  useEffect(() => {
    fetchMyMaps()
      .then(setMaps)
      .catch((err) => {
        if (isLoggedOut(err)) {
          logout()
          navigate('/community/login?next=/community/studio', true)
        } else setError(errorText(err))
      })
  }, [])

  async function remove(m: MapSummary) {
    if (!window.confirm(`Delete "${m.title}"? Its link will stop working. This cannot be undone.`)) return
    try {
      await deleteMap(m.id)
      setMaps((list) => list?.filter((x) => x.id !== m.id) ?? null)
    } catch (err) {
      setError(errorText(err))
    }
  }

  return (
    <main className="cm-page">
      <div className="cm-page-head">
        <h1>My maps</h1>
        <a className="cm-btn cm-btn-primary" href="/community/studio/new" onClick={onLink}>
          + New map
        </a>
      </div>
      {welcome && <p className="cm-success">Your email is confirmed. Welcome! Start with "New map".</p>}
      {error && <p className="cm-error">{error}</p>}
      {maps?.length === 0 && (
        <div className="cm-empty">
          <p>You have no maps yet.</p>
          <a className="cm-btn cm-btn-primary" href="/community/studio/new" onClick={onLink}>
            Draw my first map
          </a>
        </div>
      )}
      <div className="cm-grid">
        {maps?.map((m) => (
          <MapCard key={m.id} m={m} mine onDelete={() => remove(m)} />
        ))}
      </div>
    </main>
  )
}

export function ProfilePage({ username }: { username: string }) {
  const [data, setData] = useState<{ mapper: PublicMapper; maps: MapSummary[] } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    fetchProfile(username)
      .then((d) => {
        setData(d)
        document.title = `${d.mapper.display_name || d.mapper.username} — Map makers`
      })
      .catch((err) => setError(errorText(err)))
  }, [username])
  if (error) return <main className="cm-page"><p className="cm-error">{error}</p></main>
  if (!data) return <main className="cm-page" />
  return (
    <main className="cm-page">
      <section className="cm-profile">
        <div className="cm-avatar" aria-hidden="true">{(data.mapper.display_name || data.mapper.username)[0].toUpperCase()}</div>
        <div>
          <h1 dir="auto">{data.mapper.display_name || data.mapper.username}</h1>
          <p className="cm-muted">@{data.mapper.username} · joined {date(data.mapper.created_at)} · {data.maps.length} public maps</p>
          {data.mapper.bio && <p dir="auto">{data.mapper.bio}</p>}
        </div>
      </section>
      {data.maps.length === 0 && <p className="cm-empty">No public maps yet.</p>}
      <div className="cm-grid">
        {data.maps.map((m) => (
          <MapCard key={m.id} m={m} />
        ))}
      </div>
    </main>
  )
}

export function AccountPage() {
  const [me, setMe] = useState<Me | null>(null)
  const [name, setName] = useState('')
  const [bio, setBio] = useState('')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [pwMsg, setPwMsg] = useState('')
  const [pwError, setPwError] = useState('')

  useEffect(() => {
    fetchMe()
      .then((m) => {
        setMe(m)
        setName(m.display_name ?? '')
        setBio(m.bio ?? '')
      })
      .catch((err) => {
        if (isLoggedOut(err)) {
          logout()
          navigate('/community/login?next=/community/account', true)
        } else setError(errorText(err))
      })
  }, [])

  async function saveProfile(e: FormEvent) {
    e.preventDefault()
    setMsg('')
    setError('')
    try {
      setMe(await updateMe(name, bio))
      setMsg('Saved.')
    } catch (err) {
      setError(errorText(err))
    }
  }

  async function savePassword(e: FormEvent) {
    e.preventDefault()
    setPwMsg('')
    setPwError('')
    try {
      const { token } = await changePassword(current, password)
      saveLogin(token, me!.username)
      setCurrent('')
      setPassword('')
      setPwMsg('Password changed. You were logged out on your other devices.')
    } catch (err) {
      setPwError(errorText(err))
    }
  }

  if (!me) return <main className="cm-page">{error && <p className="cm-error">{error}</p>}</main>
  return (
    <main className="cm-page cm-narrow">
      <h1>My account</h1>
      <p className="cm-muted">
        @{me.username} · {me.email} ·{' '}
        <a href={`/u/${me.username}`} onClick={onLink}>
          my public profile
        </a>
      </p>
      <form className="cm-card cm-form" onSubmit={saveProfile}>
        <h2>Profile</h2>
        <label>
          Name shown on your maps
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} dir="auto" />
        </label>
        <label>
          About you
          <textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={500} rows={3} dir="auto" />
        </label>
        {msg && <p className="cm-success">{msg}</p>}
        {error && <p className="cm-error">{error}</p>}
        <button className="cm-btn cm-btn-primary">Save profile</button>
      </form>
      <form className="cm-card cm-form" onSubmit={savePassword}>
        <h2>Password</h2>
        <label>
          Current password
          <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
        </label>
        <label>
          New password (at least 8 characters)
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} maxLength={200} autoComplete="new-password" required />
        </label>
        {pwMsg && <p className="cm-success">{pwMsg}</p>}
        {pwError && <p className="cm-error">{pwError}</p>}
        <button className="cm-btn">Change password</button>
      </form>
    </main>
  )
}
