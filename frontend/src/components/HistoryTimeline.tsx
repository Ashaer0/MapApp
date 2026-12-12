import { useEffect, useRef, useState } from 'react'
import type * as maplibregl from 'maplibre-gl'
import type { Player } from '../map/historyPlayer'
import type { HistoryEvent, HistoryStep } from '../types'

interface Props {
  map: maplibregl.Map
  story: HistoryEvent
  seek: { at: string; n: number } | null // a step was clicked in the panel: jump to its time (n changes on every click)
  onStepChange: (step: HistoryStep | null, playing: boolean) => void // the clock reached another step
}

const PLAY_SECONDS = 40 // at 1×, the whole timeline plays in 40 seconds, however long the real event was

// Same maths as historyPlayer's toMinutes (that file is only loaded later, so it's repeated here)
function toMinutes(time: string): number {
  const [date, clock] = time.split('T')
  const [y, m, d] = date.split('-').map(Number)
  const [h, min] = clock.split(':').map(Number)
  return Date.UTC(y, m - 1, d, h, min) / 60_000
}

// The time bar under the map: Play/Pause, the clock, a slider to move through the story, and the speed.
// It owns the clock, so only this small bar re-draws 60 times a second, not the whole map page.
export default function HistoryTimeline({ map, story, seek, onStepChange }: Props) {
  const start = toMinutes(story.starts_at)
  const total = toMinutes(story.ends_at) - start // minutes
  const steps = story.steps.map((s) => ({ step: s, t: toMinutes(s.happens_at) - start }))

  const [t, setT] = useState(0) // minutes from the start
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const player = useRef<Player | null>(null)
  // The latest values, for code that runs between renders (the animation frames, the step effect)
  const tRef = useRef(0)
  tRef.current = t
  const playingRef = useRef(false)
  playingRef.current = playing

  // A step clicked in the panel: jump to its time. Done while rendering (React's way to react to a changed prop).
  const [seenSeek, setSeenSeek] = useState(seek?.n)
  if (seek && seek.n !== seenSeek) {
    setSeenSeek(seek.n)
    setT(Math.min(total, Math.max(0, toMinutes(seek.at) - start)))
  }

  // The player is downloaded the first time a story opens, then drawn at the start
  useEffect(() => {
    let cancelled = false
    let created: Player | null = null
    import('../map/historyPlayer').then(({ createPlayer }) => {
      if (cancelled) return
      created = createPlayer(map, story)
      player.current = created
      created.draw(0)
    })
    return () => {
      cancelled = true
      created?.destroy()
      player.current = null
    }
  }, [map, story])

  // Every time the clock moves: draw the movers there
  useEffect(() => {
    player.current?.draw(t)
  }, [t])

  // The step whose time has come (the last one at or before t) → the panel opens it and the camera moves
  const current = steps.filter((s) => s.t <= t).pop()?.step ?? null
  useEffect(() => {
    onStepChange(current, playingRef.current)
  }, [current?.id])

  // Playing: about 60 times a second, move the clock forward by the time that passed
  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const minutes = ((now - last) / (PLAY_SECONDS * 1000)) * total * speed
      last = now
      const next = Math.min(total, tRef.current + minutes) // tRef: the slider may have been dragged meanwhile
      setT(next)
      if (next >= total) setPlaying(false) // the end: stop
      else frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [playing, speed, total])

  // Space = play / pause (not while typing)
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement).tagName
      if (e.code !== 'Space' || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(tag)) return
      e.preventDefault()
      togglePlay()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function togglePlay() {
    if (!playing && t >= total) setT(0) // at the end: start again
    setPlaying(!playing)
  }

  // The clock as the story's local time: "09:42", with the day when the story lasts more than a day
  const now = new Date((start + t) * 60_000)
  const clock = `${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}`
  const multiDay = story.starts_at.slice(0, 10) !== story.ends_at.slice(0, 10)
  const day = now.toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })

  return (
    <div className="history-timeline" role="group" aria-label="Story timeline">
      <button type="button" className="history-play" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}>
        {playing ? (
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 2.5h3v11H4zM9 2.5h3v11H9z" />
          </svg>
        ) : (
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 2.5v11l9-5.5z" />
          </svg>
        )}
      </button>

      <div className="history-time">
        <span className="history-time-clock">{clock}</span>
        <span className="history-time-day">{multiDay ? day : story.time_label || day}</span>
      </div>

      <div className="history-track">
        {/* A small gold mark where each step starts */}
        <div className="history-ticks" aria-hidden="true">
          {steps.map((s) => (
            <span key={s.step.id} style={{ left: `${(s.t / total) * 100}%` }} />
          ))}
        </div>
        <input
          type="range"
          min={0}
          max={total}
          step={1}
          value={Math.round(t)}
          onChange={(e) => setT(Number(e.target.value))}
          aria-label="Time"
          aria-valuetext={clock}
        />
      </div>

      <div className="history-speed" role="group" aria-label="Speed">
        {[1, 2, 4].map((s) => (
          <button key={s} type="button" aria-pressed={speed === s} className={speed === s ? 'active' : ''} onClick={() => setSpeed(s)}>
            {s}×
          </button>
        ))}
      </div>
    </div>
  )
}