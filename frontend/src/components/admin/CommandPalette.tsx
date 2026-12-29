// CommandPalette.tsx: The admin's quick search (Ctrl K / ⌘ K): jump to a section, start an action,
// or find an event by its title. Arrow keys move, Enter opens, Esc closes.
import { useEffect, useMemo, useRef, useState } from 'react'
import { fetchAdminEvents } from '../../api/admin'
import type { AdminEvent } from '../../types'
import { ago } from './place'

export interface Command {
  id: string
  label: string
  group: 'Go to' | 'Actions'
  hint?: string
  run: () => void
}

interface Props {
  commands: Command[]
  searchEvents: boolean // editors and admins: also find events
  onOpenEvent: (id: number) => void
  onClose: () => void
}

interface Row {
  key: string
  label: string
  group: string
  hint?: string
  color?: string
  run: () => void
}

export default function CommandPalette({ commands, searchEvents, onOpenEvent, onClose }: Props) {
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const [events, setEvents] = useState<AdminEvent[]>([])
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)

  useEffect(() => {
    input.current?.focus()
    if (searchEvents) fetchAdminEvents().then(setEvents).catch(() => {})
  }, [searchEvents])

  const rows: Row[] = useMemo(() => {
    const term = q.trim().toLowerCase()
    const match = (s: string) => term === '' || s.toLowerCase().includes(term)
    const out: Row[] = commands.filter((c) => match(c.label)).map((c) => ({ key: c.id, label: c.label, group: c.group, hint: c.hint, run: c.run }))
    if (term.length >= 2) {
      events
        .filter((e) => e.title.toLowerCase().includes(term))
        .slice(0, 8)
        .forEach((e) =>
          out.push({
            key: `e${e.id}`,
            label: e.title,
            group: 'Events',
            hint: `${e.status === 'unverified' ? 'to review' : e.status} · ${ago(e.occurred_at)}`,
            color: e.type_color ?? '#8b95a3',
            run: () => onOpenEvent(e.id),
          }),
        )
    }
    // Same order as the groups: Go to, Actions, Events
    const order = ['Go to', 'Actions', 'Events']
    return out.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group))
  }, [q, commands, events])

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [at])

  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setAt((i) => Math.min(i + 1, rows.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setAt((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const r = rows[at]
      if (r) {
        onClose()
        r.run()
      }
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }

  return (
    <div className="cmdk-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Quick search">
        <div className="cmdk-input">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#5b6670" strokeWidth="2" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input
            ref={input}
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setAt(0)
            }}
            onKeyDown={onKey}
            placeholder={searchEvents ? 'Go to a section, or find an event…' : 'Go to a section…'}
            role="combobox"
            aria-expanded="true"
            aria-controls="cmdk-list"
            aria-activedescendant={rows[at] ? `cmdk-${rows[at].key}` : undefined}
          />
          <span className="kbd">Esc</span>
        </div>
        <ul className="cmdk-list" id="cmdk-list" role="listbox" ref={list}>
          {rows.length === 0 && <li className="adm-empty">Nothing found for "{q}".</li>}
          {rows.map((r, i) => {
            const head = i === 0 || rows[i - 1].group !== r.group ? r.group : null
            return [
              head && (
                <li key={`g-${head}`} className="cmdk-group" role="presentation">
                  {head}
                </li>
              ),
              <li
                key={r.key}
                id={`cmdk-${r.key}`}
                className="cmdk-item"
                role="option"
                aria-selected={i === at}
                onMouseMove={() => setAt(i)}
                onClick={() => {
                  onClose()
                  r.run()
                }}
              >
                {r.color && <span className="type-dot" style={{ background: r.color, margin: 0 }} />}
                <span dir="auto" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {r.label}
                </span>
                {r.hint && <span className="hint">{r.hint}</span>}
              </li>,
            ]
          })}
        </ul>
        <div className="cmdk-foot">
          <span>
            <span className="kbd">↑</span> <span className="kbd">↓</span> move
          </span>
          <span>
            <span className="kbd">Enter</span> open
          </span>
          <span>
            <span className="kbd">Esc</span> close
          </span>
        </div>
      </div>
    </div>
  )
}
