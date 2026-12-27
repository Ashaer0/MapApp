import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AdBox } from './Ads'

export type View = 'map' | 'events' | 'news' | 'forces' | 'reach' | 'articles' | 'history'


const LABELS: Record<View, string> = {
  map: 'Now',
  events: 'Events',
  news: 'News',
  forces: 'Forces',
  reach: 'Weapon reach',
  articles: 'Articles',
  history: 'Stories',
}
// The tabs of the panel. Articles opens from the top bar; Weapon reach is off for now
// (back about a week after the site is published: add 'reach' here).
const TABS: View[] = ['map', 'events', 'news', 'forces', 'history']

const FOLD_KEY = 'side_folded' // the visitor's choice, kept in this browser

interface Props {
  view: View
  onView: (view: View) => void
  newCount: number // news that arrived since the visitor last opened News
  summary: ReactNode // phones: what the lowered panel shows (the newest event)
  expanded: boolean // phones: the panel is pulled up
  onExpanded: (up: boolean) => void
  children: ReactNode // the chosen page
}

// The white panel on the left: tabs (Now, Events, News, Forces, Stories) and the chosen page.
// Computers: it can be hidden, to give the map the room. Phones: a sheet at the bottom of the map,
// lowered (the newest event) or pulled up (the tabs and the page).
export default function Sidebar({ view, onView, newCount, summary, expanded, onExpanded, children }: Props) {
  const [folded, setFolded] = useState(() => localStorage.getItem(FOLD_KEY) === '1')
  function fold(next: boolean) {
    setFolded(next)
    localStorage.setItem(FOLD_KEY, next ? '1' : '0')
  }

  // Keep the open tab in sight (phones: the tabs can scroll sideways)
  const activeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [view])

  return (
    <>
      <aside className={`sidebar view-${view}${folded ? ' folded' : ''}${expanded ? ' up' : ''}`} aria-label="What is happening">
        <button
          type="button"
          className="side-handle"
          aria-expanded={expanded}
          aria-label={expanded ? 'Lower the panel' : 'Pull up the panel'}
          onClick={() => onExpanded(!expanded)}
        />
        <div className="side-summary">{summary}</div>

        <nav className="side-tabs" aria-label="Panel">
          {TABS.map((v) => (
            <button
              key={v}
              ref={v === view ? activeRef : undefined}
              type="button"
              className={v === view ? 'side-tab active' : 'side-tab'}
              aria-current={v === view ? 'page' : undefined}
              onClick={() => onView(v)}
            >
              {LABELS[v]}
              {v === 'news' && newCount > 0 && <span className="side-badge">{newCount}</span>}
            </button>
          ))}
          {view === 'articles' && (
            <button type="button" className="side-tab active" aria-current="page">
              Articles
            </button>
          )}
          <button type="button" className="side-fold" onClick={() => fold(true)} aria-label="Hide the panel" title="Hide the panel">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M9 4v16M16 9l-3 3 3 3" />
            </svg>
          </button>
        </nav>

        <div className="side-body">{children}</div>

        {/* The "Side panel" ads (Ads tab of the admin). Nothing when there are none. */}
        <AdBox zone="sidebar" className="side-ad" />

        {/* Links to the About, Contact and Privacy pages, at the bottom of the panel */}
        <footer className="side-foot">
          <a href="/about">About</a>
          <a href="/contact">Contact</a>
          <a href="/privacy">Privacy</a>
        </footer>
      </aside>

      {/* Computers: the panel is hidden → a button on the map brings it back */}
      {folded && (
        <button type="button" className="side-unfold" onClick={() => fold(false)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <path d="M9 4v16M13 9l3 3-3 3" />
          </svg>
          Show panel
        </button>
      )}
    </>
  )
}
