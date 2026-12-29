import { countryName } from '../map/filters'
import { agoText } from '../utils/ago'
import type { MapEvent } from '../types'

interface Props {
  events: MapEvent[] // the selected country's events, newest first
  onPick: (event: MapEvent) => void // opens it in the panel and the map flies there
}

const MAX_SHOWN = 100 // a long list is slow and nobody scrolls that far

// Events page of the side panel: the confirmed events, newest first. Clicking one opens it.
export default function EventsFeed({ events, onPick }: Props) {
  return (
    <section className="now" aria-labelledby="events-title">
      <h2 id="events-title" className="now-title">
        Confirmed events
      </h2>
      {events.length === 0 && <p className="side-note">No events here yet.</p>}
      <ul className="now-events">
        {events.slice(0, MAX_SHOWN).map((e) => (
          <li key={e.id}>
            <button type="button" className="now-event" onClick={() => onPick(e)}>
              <span className="now-dot" style={{ background: e.color ?? '#c0262d' }} aria-hidden="true" />
              <span className="now-event-text">
                <span className="now-event-title" dir="auto">
                  {e.title}
                </span>
                <span className="now-event-meta">
                  {e.type_name}
                  {e.location_name ? (
                    <>
                      {' · '}
                      <bdi>{e.location_name}</bdi>
                    </>
                  ) : (
                    e.country_code && ` · ${countryName(e.country_code)}`
                  )}{' '}
                  · {agoText(e.occurred_at)}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
