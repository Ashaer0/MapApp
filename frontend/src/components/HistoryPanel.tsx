import { useEffect } from 'react'
import { articleImageUrl } from '../api/articles'
import { storyDay } from '../map/historyLayer'
import type { HistorySummary } from '../types'

// How long the real event took, from the timeline's start to its end: "45 min", "6 h 30 min", "2 days 4 h"
function duration(s: HistorySummary): string {
  const minutes = Math.round((Date.parse(s.ends_at + 'Z') - Date.parse(s.starts_at + 'Z')) / 60_000)
  const ar = s.language === 'ar'
  const [d, h, m] = [Math.floor(minutes / 1440), Math.floor((minutes % 1440) / 60), minutes % 60]
  const parts = ar
    ? [d && `${d} يوم`, h && `${h} س`, !d && m && `${m} د`] // س = ساعة، د = دقيقة
    : [d && `${d} ${d === 1 ? 'day' : 'days'}`, h && `${h} h`, !d && m && `${m} min`] // minutes only matter under a day
  return parts.filter(Boolean).join(' ') || (ar ? '0 د' : '0 min')
}

// The facts line of a card: it tells visitors the story plays on the map. Movers are left out when there are none.
function facts(s: HistorySummary): string {
  const ar = s.language === 'ar'
  const parts = ar
    ? [`الخطوات: ${s.step_count}`, `المدة: ${duration(s)}`, s.mover_count > 0 && `على الخريطة: ${s.mover_count}`]
    : [`${s.step_count} ${s.step_count === 1 ? 'step' : 'steps'}`, duration(s), s.mover_count > 0 && `${s.mover_count} ${s.mover_count === 1 ? 'mover' : 'movers'}`]
  return parts.filter(Boolean).join(' · ')
}

interface Props {
  stories: HistorySummary[] // every published story
  loading: boolean // a story is being opened
  error: string
  onOpen: (id: number) => void
  onClose: () => void // leave History: back to the normal map
}

// History mode, before a story is chosen: the list of stories floating over the map
// (the side panel is hidden; each story also has a gold label on the map).
export default function HistoryPanel({ stories, loading, error, onOpen, onClose }: Props) {
  // Esc leaves History
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <aside className="story-panel" aria-labelledby="history-list-title">
      <header className="story-head">
        <span className="history-kicker">History</span>
        <button type="button" className="story-close" onClick={onClose} aria-label="Close history" title="Close history">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>

      <div className="story-scroll">
        <h1 id="history-list-title" className="story-title">
          Past events, step by step
        </h1>
        <p className="story-summary">Choose a story to see how it happened on the map, with a timeline you can play. The gold labels on the map open them too.</p>

        {error && <p className="story-note side-error">{error}</p>}
        {loading && <p className="story-note">Opening the story…</p>}
        {!error && stories.length === 0 && <p className="story-note">No stories yet.</p>}

        <ul className="story-list">
          {stories.map((s) => (
            <li key={s.id} dir={s.language === 'ar' ? 'rtl' : 'ltr'}>
              <button type="button" className="story-list-item" onClick={() => onOpen(s.id)} disabled={loading}>
                {s.cover_image_id !== null && <img src={articleImageUrl(s.cover_image_id)} alt="" loading="lazy" />}
                <span className="story-list-meta">
                  {storyDay(s.starts_at, s.language)} · {s.country_name ?? s.country_code}
                </span>
                <span className="story-list-title">{s.title}</span>
                {s.summary && <span className="story-list-summary">{s.summary}</span>}
                <span className="story-list-facts">
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M4 2.5v11l9-5.5z" />
                  </svg>
                  {facts(s)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  )
}