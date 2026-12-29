import { useEffect, useState, type FormEvent } from 'react'
import {
  changePassword, deleteMap, errorText, fetchGallery, fetchMe, fetchMyMaps, fetchProfile, fetchProviders, isLoggedOut, linkProvider, loggedInAs, logout, mapLink,
  saveLogin, unlinkProvider, updateMe, SOCIAL_SITES, type MapSummary, type Me, type Provider, type PublicMapper, type Socials,
} from './api'
import Preview from './Preview'
import { BrandIcon, SocialLinks } from './Social'
import { SITE_INFO } from './socialSites'
import { siGoogle, siX } from 'simple-icons'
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

  function changeSort(next: 'new' | 'popular') {
    if (next === sort) return
    setLoading(true)
    setPage(1)
    setSort(next)
  }

  function clearSearch() {
    setQ('')
    if (!search) return
    setLoading(true)
    setPage(1)
    setSearch('')
  }

  // The map makers in this list, the most viewed first (from the maps shown: no extra request)
  const makers = [...maps.reduce((acc, m) => {
    const cur = acc.get(m.username) ?? { username: m.username, name: m.display_name || m.username, maps: 0, views: 0 }
    cur.maps++
    cur.views += m.views
    return acc.set(m.username, cur)
  }, new Map<string, { username: string; name: string; maps: number; views: number }>()).values()]
    .sort((x, y) => y.views - x.views)
    .slice(0, 5)
  const me = loggedInAs()

  return (
    <main className="pf gl">
      <aside className="pf-panel" aria-label="Community maps">
        <span className="vw-kicker">Community</span>
        <div>
          <h1 className="gl-title">Community maps</h1>
          <p className="pf-bio">Frontlines, battles, history and more, drawn by map makers. Copy one to change it, or make your own and share it with a link.</p>
        </div>

        <form onSubmit={submit} className="pf-search gl-search" role="search">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search maps or map makers" aria-label="Search maps or map makers" dir="auto" />
        </form>

        <section className="pf-section">
          <h2 className="cm-section-title">Order</h2>
          <div className="cm-segment gl-sort" role="group" aria-label="Order">
            <button type="button" className={sort === 'new' ? 'active' : ''} onClick={() => changeSort('new')}>
              Newest
            </button>
            <button type="button" className={sort === 'popular' ? 'active' : ''} onClick={() => changeSort('popular')}>
              Most viewed
            </button>
          </div>
        </section>

        <a className="gl-make" href={me ? '/community/studio/new' : '/community/register'} onClick={onLink}>
          <span className="ed-live-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </span>
          <span>
            <strong>Make your own map</strong>
            <span className="cm-muted">Draw it, or start from the W3Map live map: frontlines, bases, events.</span>
          </span>
        </a>

        {makers.length > 0 && (
          <section className="pf-section">
            <h2 className="cm-section-title">Map makers</h2>
            <ul className="gl-makers">
              {makers.map((m) => (
                <li key={m.username}>
                  <a href={`/u/${m.username}`} onClick={onLink}>
                    <span className="vw-avatar" aria-hidden="true">
                      {m.name[0].toUpperCase()}
                    </span>
                    <span className="gl-maker-text">
                      <strong dir="auto">{m.name}</strong>
                      <span className="cm-muted">
                        {m.maps} {m.maps === 1 ? 'map' : 'maps'} · {m.views.toLocaleString('en')} views
                      </span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </aside>

      <section className="pf-maps" aria-label="Maps">
        <div className="pf-toolbar">
          <h2>{search ? <>Results for “{search}”</> : sort === 'popular' ? 'Most viewed maps' : 'Newest maps'}</h2>
          {search && (
            <button type="button" className="cm-btn cm-btn-small" onClick={clearSearch}>
              Clear search
            </button>
          )}
        </div>
        {error && <p className="cm-error">{error}</p>}
        {loading && maps.length === 0 && <p className="cm-muted">Loading…</p>}
        {!loading && maps.length === 0 && !error && (
          <div className="pf-empty">
            <p>
              <strong>{search ? 'No map matches your search.' : 'No public maps yet.'}</strong>
            </p>
            {search ? (
              <p className="cm-muted">Try other words, or a map maker's name.</p>
            ) : (
              <a className="cm-btn cm-btn-primary" href={me ? '/community/studio/new' : '/community/register'} onClick={onLink}>
                Be the first
              </a>
            )}
          </div>
        )}
        <div className="cm-grid pf-grid">
          {maps.map((m) => (
            <MapCard key={m.id} m={m} />
          ))}
        </div>
        {more && (
          <button type="button" className="cm-btn cm-more" onClick={() => setPage((p) => p + 1)}>
            Show more
          </button>
        )}
      </section>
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

// A map maker's page (/u/username), laid out like the shared map page: the profile in a side panel, their maps beside it
export function ProfilePage({ username }: { username: string }) {
  const [data, setData] = useState<{ mapper: PublicMapper; maps: MapSummary[] } | null>(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<'new' | 'popular'>('new')
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    fetchProfile(username)
      .then((d) => {
        setData(d)
        document.title = `${d.mapper.display_name || d.mapper.username} — Map makers`
      })
      .catch((err) => setError(errorText(err)))
  }, [username])

  if (error)
    return (
      <main className="cm-auth">
        <div className="cm-card">
          <h1>Map maker not found</h1>
          <p className="cm-muted">{error}</p>
          <a className="cm-btn cm-btn-primary" href="/community" onClick={onLink}>
            See the gallery
          </a>
        </div>
      </main>
    )
  if (!data) return <main className="pf" aria-busy="true" />

  const { mapper, maps } = data
  const name = mapper.display_name || mapper.username
  const own = loggedInAs()?.toLowerCase() === mapper.username.toLowerCase()
  const views = maps.reduce((n, m) => n + m.views, 0)
  const shapes = maps.reduce((n, m) => n + m.shape_count, 0)
  const needle = q.trim().toLowerCase()
  const shown = maps
    .filter((m) => !needle || m.title.toLowerCase().includes(needle) || (m.description ?? '').toLowerCase().includes(needle))
    .sort((x, y) => (sort === 'popular' ? y.views - x.views : (y.published_at ?? '').localeCompare(x.published_at ?? '')))
  const link = `${window.location.origin}/u/${mapper.username}`

  return (
    <main className="pf">
      <aside className="pf-panel" aria-label={`About ${name}`}>
        <span className="vw-kicker">Map maker</span>
        <div className="pf-who">
          <div className="pf-avatar" aria-hidden="true">
            {name[0].toUpperCase()}
          </div>
          <div>
            <h1 dir="auto">{name}</h1>
            <p className="cm-muted">
              @{mapper.username}
              {mapper.x_verified && (
                <span className="cm-verified pf-verified" title="They logged in with their X account">
                  ✓
                </span>
              )}
            </p>
          </div>
        </div>
        {mapper.bio && (
          <p className="pf-bio" dir="auto">
            {mapper.bio}
          </p>
        )}

        <dl className="vw-stats">
          <div>
            <dt>Maps</dt>
            <dd>{maps.length}</dd>
          </div>
          <div>
            <dt>Views</dt>
            <dd>{views.toLocaleString('en')}</dd>
          </div>
          <div>
            <dt>Shapes</dt>
            <dd>{shapes.toLocaleString('en')}</dd>
          </div>
        </dl>
        <p className="cm-muted pf-joined">Joined {date(mapper.created_at)}</p>

        {Object.values(mapper.socials ?? {}).some(Boolean) && (
          <section className="pf-section">
            <h2 className="cm-section-title">Find them on</h2>
            <SocialLinks socials={mapper.socials} xVerified={mapper.x_verified} />
          </section>
        )}

        <div className="pf-actions">
          {own ? (
            <a className="cm-btn cm-btn-primary" href="/community/account" onClick={onLink}>
              Edit my profile
            </a>
          ) : null}
          <button type="button" className="cm-btn" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}>
            {copied ? 'Link copied ✓' : 'Copy profile link'}
          </button>
        </div>
      </aside>

      <section className="pf-maps" aria-label="Maps">
        <div className="pf-toolbar">
          <h2>
            Maps <span className="ed-layer-count">{maps.length}</span>
          </h2>
          <span className="pf-gap" />
          {maps.length > 3 && (
            <label className="pf-search">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${name}'s maps`} aria-label="Search the maps" dir="auto" />
            </label>
          )}
          {maps.length > 1 && (
            <div className="cm-tabs" role="group" aria-label="Order">
              <button type="button" className={sort === 'new' ? 'cm-tab active' : 'cm-tab'} onClick={() => setSort('new')}>
                Newest
              </button>
              <button type="button" className={sort === 'popular' ? 'cm-tab active' : 'cm-tab'} onClick={() => setSort('popular')}>
                Most viewed
              </button>
            </div>
          )}
        </div>

        {maps.length === 0 ? (
          <div className="pf-empty">
            <p>
              <strong>No public maps yet.</strong>
            </p>
            {own ? (
              <a className="cm-btn cm-btn-primary" href="/community/studio/new" onClick={onLink}>
                Draw your first map
              </a>
            ) : (
              <p className="cm-muted">Maps {name} makes public will show here.</p>
            )}
          </div>
        ) : shown.length === 0 ? (
          <p className="cm-empty">No map matches “{q}”.</p>
        ) : (
          <div className="cm-grid pf-grid">
            {shown.map((m) => (
              <MapCard key={m.id} m={m} />
            ))}
          </div>
        )}
      </section>
    </main>
  )
}

export function AccountPage() {
  const query = new URLSearchParams(window.location.search)
  const [me, setMe] = useState<Me | null>(null)
  const [name, setName] = useState('')
  const [bio, setBio] = useState('')
  const [socials, setSocials] = useState<Socials>({})
  const [msg, setMsg] = useState(query.get('linked') ? `Your ${query.get('linked') === 'x' ? 'X' : 'Google'} account is linked.` : '')
  const [error, setError] = useState('')
  const [providers, setProviders] = useState<Provider[]>([])
  const [linkError, setLinkError] = useState('')
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [pwMsg, setPwMsg] = useState('')
  const [pwError, setPwError] = useState('')

  function show(m: Me) {
    setMe(m)
    setName(m.display_name ?? '')
    setBio(m.bio ?? '')
    setSocials(m.socials ?? {})
  }

  useEffect(() => {
    fetchMe()
      .then(show)
      .catch((err) => {
        if (isLoggedOut(err)) {
          logout()
          navigate('/community/login?next=/community/account', true)
        } else setError(errorText(err))
      })
    fetchProviders()
      .then(setProviders)
      .catch(() => setProviders([]))
  }, [])

  async function saveProfile(e: FormEvent) {
    e.preventDefault()
    setMsg('')
    setError('')
    try {
      show(await updateMe(name, bio, socials))
      setMsg('Saved.')
    } catch (err) {
      setError(errorText(err))
    }
  }

  async function link(p: Provider) {
    setLinkError('')
    try {
      await linkProvider(p) // the page goes to Google / X, and comes back here
    } catch (err) {
      setLinkError(errorText(err))
    }
  }

  async function unlink(p: Provider) {
    if (!window.confirm(`Unlink ${p === 'x' ? 'X' : 'Google'}? You won't be able to log in with it anymore.`)) return
    setLinkError('')
    try {
      show(await unlinkProvider(p))
    } catch (err) {
      setLinkError(errorText(err))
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
      setPwMsg(me!.has_password ? 'Password changed. You were logged out on your other devices.' : 'Password set. You can now also log in with it.')
      setMe({ ...me!, has_password: true })
    } catch (err) {
      setPwError(errorText(err))
    }
  }

  if (!me) return <main className="cm-page">{error && <p className="cm-error">{error}</p>}</main>
  const linked = (p: Provider) => me.identities.find((i) => i.provider === p)
  const shownProviders = (['google', 'x'] as const).filter((p) => providers.includes(p) || linked(p))

  return (
    <main className="cm-page cm-narrow">
      <h1>My account</h1>
      {query.has('welcome') && <p className="cm-success">Welcome, @{me.username}! Add your name and your social accounts, then draw your first map.</p>}
      <p className="cm-muted">
        @{me.username}
        {me.email && ` · ${me.email}`} ·{' '}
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
        <div className="cm-section-title">Your social accounts (on your profile)</div>
        {SOCIAL_SITES.map((site) => (
          <label key={site} className="cm-social-input">
            <span className="cm-social-name">
              <BrandIcon icon={SITE_INFO[site].icon} /> {SITE_INFO[site].label}
            </span>
            <input
              value={socials[site] ?? ''}
              onChange={(e) => setSocials({ ...socials, [site]: e.target.value })}
              placeholder={SITE_INFO[site].placeholder}
              maxLength={200}
              dir="ltr"
            />
          </label>
        ))}
        {msg && <p className="cm-success">{msg}</p>}
        {error && <p className="cm-error">{error}</p>}
        <button className="cm-btn cm-btn-primary">Save profile</button>
      </form>

      {shownProviders.length > 0 && (
        <div className="cm-card cm-form">
          <h2>Log in with</h2>
          <p className="cm-muted cm-small">Link Google or X to log in with one click. A linked X account gets a ✓ next to it on your profile.</p>
          {shownProviders.map((p) => {
            const id = linked(p)
            return (
              <div key={p} className="cm-linked-row">
                <BrandIcon icon={p === 'google' ? siGoogle : siX} size={20} color={p === 'google' ? `#${siGoogle.hex}` : undefined} />
                <div className="cm-linked-text">
                  <strong>{p === 'google' ? 'Google' : 'X'}</strong>
                  <span className="cm-muted cm-small">{id ? (p === 'x' ? `@${id.handle}` : id.handle) || 'Linked' : 'Not linked'}</span>
                </div>
                {id ? (
                  <button type="button" className="cm-btn cm-btn-small" onClick={() => unlink(p)}>
                    Unlink
                  </button>
                ) : (
                  <button type="button" className="cm-btn cm-btn-small cm-btn-primary" onClick={() => link(p)} disabled={!providers.includes(p)}>
                    Link
                  </button>
                )}
              </div>
            )
          })}
          {linkError && <p className="cm-error">{linkError}</p>}
        </div>
      )}

      <form className="cm-card cm-form" onSubmit={savePassword}>
        <h2>Password</h2>
        {me.has_password ? (
          <label>
            Current password
            <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
          </label>
        ) : (
          <p className="cm-muted cm-small">You log in with {me.identities.map((i) => (i.provider === 'x' ? 'X' : 'Google')).join(' / ')}. Choose a password to also log in with your username.</p>
        )}
        <label>
          New password (at least 8 characters)
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} maxLength={200} autoComplete="new-password" required />
        </label>
        {pwMsg && <p className="cm-success">{pwMsg}</p>}
        {pwError && <p className="cm-error">{pwError}</p>}
        <button className="cm-btn">{me.has_password ? 'Change password' : 'Set password'}</button>
      </form>
    </main>
  )
}
