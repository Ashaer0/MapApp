// Dashboard.tsx: The admin's first screen: what waits for review, what happened in the last day and week,
// by type and by country, and the news. Writers (no events) see the news part only.
import { useEffect, useMemo, useState } from 'react'
import { fetchAdminEvents, fetchAdminNews } from '../../api/admin'
import { fetchCountries } from '../../api/countries'
import { getErrorMessage, hasRole, isUnauthorized, type Role } from '../../api/client'
import type { AdminEvent, AdminNewsItem } from '../../types'
import { ago } from './place'

interface Props {
  name: string
  role: Role | null
  onLoggedOut: () => void
  onOpenEvent: (id: number | 'new') => void
  onGo: (tab: 'list' | 'review' | 'news') => void
}

const DAY = 24 * 60 * 60 * 1000

function greeting(): string {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export default function Dashboard({ name, role, onLoggedOut, onOpenEvent, onGo }: Props) {
  const seesEvents = hasRole(role, 'editor')
  const [events, setEvents] = useState<AdminEvent[] | null>(null)
  const [news, setNews] = useState<AdminNewsItem[] | null>(null)
  const [countryNames, setCountryNames] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [now] = useState(() => Date.now()) // "last 24 h" counts from when the dashboard opened

  useEffect(() => {
    const fail = (err: unknown) => {
      if (isUnauthorized(err)) onLoggedOut()
      else setError(getErrorMessage(err))
    }
    if (seesEvents) fetchAdminEvents().then(setEvents).catch(fail)
    fetchAdminNews()
      .then(setNews)
      .catch(() => setNews([]))
    fetchCountries()
      .then((list) => setCountryNames(Object.fromEntries(list.map((c) => [c.code, c.name_en]))))
      .catch(() => {})
  }, [seesEvents])

  const nameOf = (code: string | null) => (code ? (countryNames[code] ?? code) : 'No country')

  const stats = useMemo(() => {
    if (!events) return null
    const within = (e: AdminEvent, ms: number) => now - new Date(e.occurred_at).getTime() <= ms
    const waiting = events.filter((e) => e.status === 'unverified').sort((a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime())
    const day = events.filter((e) => within(e, DAY) && e.status !== 'false')
    const week = events.filter((e) => within(e, 7 * DAY) && e.status !== 'false')
    const prevWeek = events.filter((e) => !within(e, 7 * DAY) && within(e, 14 * DAY) && e.status !== 'false')

    const count = <K,>(list: AdminEvent[], key: (e: AdminEvent) => K) => {
      const m = new Map<K, number>()
      list.forEach((e) => m.set(key(e), (m.get(key(e)) ?? 0) + 1))
      return [...m.entries()].sort((a, b) => b[1] - a[1])
    }
    const colors = new Map(events.map((e) => [e.type_name, e.type_color ?? '#8b95a3']))
    return {
      waiting,
      oldestWaiting: waiting.at(-1) ?? null,
      day,
      dayConfirmed: day.filter((e) => e.status === 'confirmed').length,
      week,
      prevWeek: prevWeek.length,
      byType: count(week, (e) => e.type_name).map(([t, n]) => ({ label: t, n, color: colors.get(t)! })),
      byCountry: count(week, (e) => e.country_code)
        .slice(0, 6)
        .map(([c, n]) => ({ label: nameOf(c), n, color: '#1d2329' })),
    }
  }, [events, countryNames, now])

  const newsDay = news?.filter((n) => now - new Date(n.published_at).getTime() <= DAY) ?? []
  const drafts = news?.filter((n) => n.status === 'draft').length ?? 0
  const weekChange = stats ? stats.week.length - stats.prevWeek : 0

  return (
    <div className="adm-screen">
      <header className="adm-head">
        <h1>
          {greeting()}
          {name ? `, ${name}` : ''}
        </h1>
        {seesEvents && (
          <>
            {stats && stats.waiting.length > 0 && (
              <button type="button" className="abtn" onClick={() => onGo('review')}>
                Start reviewing
              </button>
            )}
            <button type="button" className="abtn primary" onClick={() => onOpenEvent('new')}>
              + New event
            </button>
          </>
        )}
        <p className="sub">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
      </header>

      {error && (
        <p className="adm-note bad" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      )}

      <div className="dash-kpis">
        {seesEvents && (
          <>
            <button type="button" className={`adm-card dash-kpi${stats && stats.waiting.length > 0 ? ' alert' : ''}`} onClick={() => onGo('review')}>
              <span className="k">Waiting for review</span>
              <span className="v">{stats ? stats.waiting.length : '…'}</span>
              <span className="s">{stats?.oldestWaiting ? `Oldest: ${ago(stats.oldestWaiting.occurred_at)}` : 'Nothing waiting'}</span>
            </button>
            <div className="adm-card dash-kpi">
              <span className="k">Events, last 24 h</span>
              <span className="v">{stats ? stats.day.length : '…'}</span>
              <span className="s">{stats ? `${stats.dayConfirmed} confirmed` : ' '}</span>
            </div>
            <div className="adm-card dash-kpi">
              <span className="k">Events, last 7 days</span>
              <span className="v">{stats ? stats.week.length : '…'}</span>
              <span className="s">
                {stats ? (weekChange === 0 ? 'Same as the week before' : `${weekChange > 0 ? '+' : '−'}${Math.abs(weekChange)} on the week before`) : ' '}
              </span>
            </div>
          </>
        )}
        <button type="button" className="adm-card dash-kpi" onClick={() => onGo('news')}>
          <span className="k">News, last 24 h</span>
          <span className="v">{news ? newsDay.length : '…'}</span>
          <span className="s">{drafts ? `${drafts} hidden from the site` : 'From the RSS feeds'}</span>
        </button>
      </div>

      {seesEvents && (
        <div className="dash-cols">
          <section className="adm-card" aria-labelledby="dash-waiting">
            <h2 id="dash-waiting">
              Waiting for review
              {stats && stats.waiting.length > 0 && (
                <button type="button" className="link-button more" onClick={() => onGo('review')}>
                  Review all {stats.waiting.length}
                </button>
              )}
            </h2>
            {!stats && <p className="adm-empty">Loading…</p>}
            {stats && stats.waiting.length === 0 && <p className="adm-empty">Nothing to review: every event has been checked.</p>}
            {stats && stats.waiting.length > 0 && (
              <ul className="dash-list">
                {stats.waiting.slice(0, 7).map((e) => (
                  <li key={e.id}>
                    <span className="type-dot" style={{ background: e.type_color ?? '#8b95a3' }} />
                    <div className="t">
                      <div dir="auto">{e.title}</div>
                      <div className="meta">
                        {e.type_name} · {nameOf(e.country_code)} · {ago(e.occurred_at)} · by {e.created_by_username}
                      </div>
                    </div>
                    <button type="button" className="abtn small" onClick={() => onOpenEvent(e.id)}>
                      Open
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <section className="adm-card" aria-labelledby="dash-types">
              <h2 id="dash-types">Last 7 days, by type</h2>
              <Bars items={stats?.byType ?? null} />
            </section>
            <section className="adm-card" aria-labelledby="dash-countries">
              <h2 id="dash-countries">Last 7 days, by country</h2>
              <Bars items={stats?.byCountry ?? null} />
            </section>
          </div>
        </div>
      )}

      {!seesEvents && (
        <section className="adm-card" aria-labelledby="dash-news">
          <h2 id="dash-news">
            Latest news
            <button type="button" className="link-button more" onClick={() => onGo('news')}>
              Open News
            </button>
          </h2>
          {!news && <p className="adm-empty">Loading…</p>}
          {news && news.length === 0 && <p className="adm-empty">No news yet.</p>}
          {news && news.length > 0 && (
            <ul className="dash-list">
              {news.slice(0, 8).map((n) => (
                <li key={n.id}>
                  <div className="t">
                    <div dir="auto">{n.title}</div>
                    <div className="meta">
                      {n.source_name} · {ago(n.published_at)}
                      {n.status === 'draft' ? ' · hidden' : ''}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}

// Horizontal bars: a label, a bar as long as its share of the biggest, and the number
function Bars({ items }: { items: { label: string; n: number; color: string }[] | null }) {
  if (!items) return <p className="adm-empty">Loading…</p>
  if (items.length === 0) return <p className="adm-empty">No events in the last 7 days.</p>
  const max = Math.max(...items.map((i) => i.n))
  return (
    <div className="dash-bars">
      {items.map((i) => (
        <div className="dash-bar" key={i.label}>
          <span title={i.label} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {i.label}
          </span>
          <span className="track" aria-hidden="true">
            <span className="fill" style={{ display: 'block', width: `${(i.n / max) * 100}%`, background: i.color }} />
          </span>
          <span className="n">{i.n}</span>
        </div>
      ))}
    </div>
  )
}
