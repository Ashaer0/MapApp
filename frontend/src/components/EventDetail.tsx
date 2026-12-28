import { useState } from 'react'
import { countryName } from '../map/filters'
import { imageUrl } from '../api/images'
import type { MapEvent } from '../types'

interface Props {
  event: MapEvent
  nearby: number // other events within 25 km in the 24 hours around it
  onBack: () => void
}

// "Today, 09:42 your time (06:42 UTC)"
function whenText(iso: string) {
  const d = new Date(iso)
  const today = new Date().toDateString() === d.toDateString()
  const day = today ? 'Today' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  const local = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  const utc = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })
  return `${day}, ${local} your time (${utc} UTC)`
}

// The site's link that opens the map on this event
const linkTo = (e: MapEvent) => `${window.location.origin}/?focus=${e.lng.toFixed(4)},${e.lat.toFixed(4)}`

// One event, open in the side panel (from the Now page, the Events page or the search)
export default function EventDetail({ event: e, nearby, onBack }: Props) {
  const [copied, setCopied] = useState(false)
  const isLink = !!e.source && /^https?:\/\//i.test(e.source)
  const sourceName = isLink ? new URL(e.source as string).hostname.replace(/^www\./, '') : e.source

  async function copy() {
    try {
      await navigator.clipboard.writeText(linkTo(e))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* the browser refused: nothing to do */
    }
  }

  async function share() {
    const data = { title: e.title, url: linkTo(e) }
    if (navigator.share) {
      try {
        await navigator.share(data)
      } catch {
        /* closed by the visitor */
      }
    } else copy()
  }

  return (
    <article className="ev-detail" aria-labelledby="ev-detail-title">
      <button type="button" className="ev-back" onClick={onBack}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M15 18l-6-6 6-6" />
        </svg>
        Back to latest
      </button>

      <div className="ev-tags">
        <span className="ev-type" style={{ ['--c' as string]: e.color ?? '#c0262d' }}>
          <span aria-hidden="true" />
          {e.type_name}
        </span>
        {e.checked && (
          <span className="ev-checked">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12l5 5L20 7" />
            </svg>
            Checked
          </span>
        )}
      </div>

      <h2 id="ev-detail-title" className="ev-title" dir="auto">
        {e.title}
      </h2>
      <p className="ev-when">
        {whenText(e.occurred_at)}
        {(e.location_name || e.country_code) && ' · '}
        {e.location_name && <bdi>{e.location_name}</bdi>}
        {e.location_name && e.country_code && ', '}
        {e.country_code && countryName(e.country_code)}
      </p>

      {typeof e.image_id === 'number' && <img className="ev-photo" src={imageUrl(e.image_id)} alt="" />}

      {e.description && (
        <p className="ev-text" dir="auto">
          {e.description}
        </p>
      )}

      <dl className="ev-facts">
        {e.source && (
          <div>
            <dt>Source</dt>
            <dd>
              {isLink ? (
                <a href={e.source as string} target="_blank" rel="noopener noreferrer">
                  {sourceName} ↗
                </a>
              ) : (
                <bdi>{sourceName}</bdi>
              )}
            </dd>
          </div>
        )}
        <div>
          <dt>Coordinates</dt>
          <dd className="ev-mono">
            {e.lat.toFixed(4)}, {e.lng.toFixed(4)}
          </dd>
        </div>
        <div>
          <dt>Nearby in 24 h</dt>
          <dd>
            {nearby} {nearby === 1 ? 'event' : 'events'}
          </dd>
        </div>
      </dl>

      <div className="ev-actions">
        <button type="button" className="ev-btn" onClick={copy}>
          {copied ? 'Link copied' : 'Copy link'}
        </button>
        <button type="button" className="ev-btn dark" onClick={share}>
          Share
        </button>
      </div>
    </article>
  )
}
