import { ALL, countryName } from '../map/filters'
import type { MapEvent } from '../types'
import { agoText } from '../utils/ago'

interface Props {
  events: MapEvent[] // the chosen country's events (all of them, any date)
  country: string // 'ALL' or a country code
  note: string | null // "Frontlines as of 26 December…", or null
  fireCount: number // fire hotspots on the map now (last 24 h)
  now: number // when the events were loaded (ms): "the last 24 hours" count back from it
  onPickCountry: (code: string) => void
  onPickEvent: (event: MapEvent) => void
  onAllEvents: () => void
}

const DAY_MS = 24 * 3600_000
const LATEST = 5 // events in the "Latest" list
const TOP_COUNTRIES = 5

// The "Now" page of the side panel: what happened in the last 24 hours, where, and the newest events.
export default function NowPanel({ events, country, note, fireCount, now, onPickCountry, onPickEvent, onAllEvents }: Props) {
  const since = now - DAY_MS
  const today = events.filter((e) => new Date(e.occurred_at).getTime() >= since && e.icon !== 'fire')

  // Events of the last 24 h by country, most first
  const byCountry = new Map<string, number>()
  for (const e of today) if (e.country_code) byCountry.set(e.country_code, (byCountry.get(e.country_code) ?? 0) + 1)
  const top = [...byCountry.entries()].sort((a, b) => b[1] - a[1]).slice(0, TOP_COUNTRIES)
  const most = top[0]?.[1] ?? 1

  const latest = [...events].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)).slice(0, LATEST)

  return (
    <div className="now">
      {note && <p className="side-note now-note">{note}</p>}

      <section aria-labelledby="now-day">
        <h2 id="now-day" className="now-title">
          Last 24 hours
        </h2>
        <div className="now-kpis">
          <div className="now-kpi">
            <strong>{today.length}</strong>
            <span>{today.length === 1 ? 'event' : 'events'}</span>
          </div>
          <div className="now-kpi">
            <strong>{country === ALL ? byCountry.size : 1}</strong>
            <span>{country === ALL && byCountry.size !== 1 ? 'countries' : 'country'}</span>
          </div>
          <div className="now-kpi">
            <strong>{fireCount.toLocaleString('en-US')}</strong>
            <span>fire hotspots</span>
          </div>
        </div>
      </section>

      {country === ALL && top.length > 0 && (
        <section aria-labelledby="now-where">
          <h2 id="now-where" className="now-title">
            Where it is happening
          </h2>
          <ul className="now-where">
            {top.map(([code, n], i) => (
              <li key={code}>
                <button type="button" className="now-where-row" onClick={() => onPickCountry(code)}>
                  <span className="now-where-name">{countryName(code)}</span>
                  <span className="now-where-bar" aria-hidden="true">
                    <span className={i === 0 ? 'top' : undefined} style={{ width: `${Math.round((n / most) * 100)}%` }} />
                  </span>
                  <span className="now-where-n">
                    {n}
                    <span className="sr-only"> events</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="now-latest">
        <div className="now-head">
          <h2 id="now-latest" className="now-title">
            Latest
          </h2>
          <button type="button" className="side-link" onClick={onAllEvents}>
            All events
          </button>
        </div>
        {latest.length === 0 && <p className="side-note">No events here yet.</p>}
        <ul className="now-events">
          {latest.map((e) => (
            <li key={e.id}>
              <button type="button" className="now-event" onClick={() => onPickEvent(e)}>
                <span className="now-dot" style={{ background: e.color ?? '#c0262d' }} aria-hidden="true" />
                <span className="now-event-text">
                  <span className="now-event-title" dir="auto">
                    {e.title}
                  </span>
                  <span className="now-event-meta">
                    {e.type_name}
                    {e.country_code && ` · ${countryName(e.country_code)}`} · {agoText(e.occurred_at)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
