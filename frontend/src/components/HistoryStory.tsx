import { useEffect, useRef, useState, type ReactNode } from 'react'
import { articleImageUrl, toEditorHtml } from '../api/articles'
import { stepTime, storyDay } from '../map/historyLayer'
import type { HistoryEvent, HistoryStep } from '../types'

interface Props {
  story: HistoryEvent
  activeStepId: number | null // the current step (null = the first one)
  onStep: (step: HistoryStep) => void // a step was chosen: the timeline jumps to it and the map moves
  onBack: () => void // back to the list of stories
  onClose: () => void // leave History: back to the normal map
  timeline: ReactNode // the time bar (HistoryTimeline): alone at the bottom of the map
}

type Tab = 'how' | 'why' | 'weapons'

// The words around the story, in the story's language
const LABELS = {
  en: {
    close: 'Close history', back: 'All stories', how: 'How it happened', why: 'Why it happened', weapons: 'Weapons used',
    step: (n: number, of: number) => `Step ${n} of ${of}`, prev: 'Previous step', next: 'Next step', source: 'Source',
    sources: 'Sources', approx: 'Routes and times on the map are approximate, based on the sources below.',
    noSteps: 'No steps yet.', noWeapons: 'No weapons listed.', noWhy: 'Nothing written yet.', time: 'Times:',
    more: 'Read more', less: 'Show less', hide: 'Hide the text', show: 'Show the text',
  },
  ar: {
    close: 'أغلق', back: 'كل القصص', how: 'كيف حدث', why: 'لماذا حدث', weapons: 'الأسلحة المستخدمة',
    step: (n: number, of: number) => `الخطوة ${n} من ${of}`, prev: 'الخطوة السابقة', next: 'الخطوة التالية', source: 'المصدر',
    sources: 'المصادر', approx: 'المسارات والأوقات على الخريطة تقريبية، بحسب المصادر أدناه.',
    noSteps: 'لا خطوات بعد.', noWeapons: 'لا أسلحة مذكورة.', noWhy: 'لم يُكتب شيء بعد.', time: 'التوقيت:',
    more: 'اقرأ المزيد', less: 'أقل', hide: 'أخفِ النص', show: 'أظهر النص',
  },
}

// One source line: a link if it's an address, plain text otherwise
function SourceLine({ text }: { text: string }) {
  if (/^https?:\/\/\S+$/.test(text)) {
    return (
      <a href={text} target="_blank" rel="noopener noreferrer">
        {text.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60)}
      </a>
    )
  }
  return <>{text}</>
}

// A step's text: 3 lines, then "Read more" if there is more (measured: it depends on the screen width)
function StepText({ text, more, less }: { text: string; more: string; less: string }) {
  const [open, setOpen] = useState(false)
  const [cut, setCut] = useState(false) // true = the 3 lines don't show it all
  const ref = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const check = () => setCut(el.scrollHeight > el.clientHeight + 1)
    check()
    const watch = new ResizeObserver(check) // the window got wider or narrower
    watch.observe(el)
    return () => watch.disconnect()
  }, [text])

  return (
    <>
      <p ref={ref} className={open ? 'dock-step-text open' : 'dock-step-text'}>
        {text}
      </p>
      {(cut || open) && (
        <button type="button" className="dock-more" onClick={() => setOpen(!open)}>
          {open ? less : more}
        </button>
      )}
    </>
  )
}

// An open history story over the map (the side panel is hidden meanwhile), in two parts:
// - one card on the left: the title, then the tabs (How / Why / Weapons);
// - the time bar alone at the bottom of the map.
// Phones: the card is a sheet at the bottom and the time bar is at the top.
export default function HistoryStory({ story, activeStepId, onStep, onBack, onClose, timeline }: Props) {
  const [tab, setTab] = useState<Tab>('how')
  const [collapsed, setCollapsed] = useState(false) // ▾: only the title and the tabs, the map gets the screen
  const lang = story.language
  const L = LABELS[lang]
  const dir = lang === 'ar' ? 'rtl' : 'ltr'

  // Esc goes back to the list of stories
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onBack()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onBack])

  const steps = story.steps
  const index = Math.max(0, steps.findIndex((s) => s.id === activeStepId)) // no step chosen yet → the first
  const step = steps[index] as HistoryStep | undefined
  const approximate = story.movers.some((m) => m.approximate)
  const sources = story.sources.split('\n').map((s) => s.trim()).filter(Boolean)

  return (
    <>
      {/* ---------- The story card: on the left (phones: at the bottom) ---------- */}
      <section className={collapsed ? 'story-card collapsed' : 'story-card'} dir={dir} aria-label={story.title}>
        {/* The title */}
        <header className="story-card-head">
          <div className="story-head">
            <button type="button" className="story-back" onClick={onBack}>
              {lang === 'ar' ? '→' : '←'} {L.back}
            </button>
            {/* ▴ folds the card: only the title and the tabs stay */}
            <button type="button" className="dock-toggle" onClick={() => setCollapsed(!collapsed)} aria-expanded={!collapsed} aria-label={collapsed ? L.show : L.hide} title={collapsed ? L.show : L.hide}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={collapsed ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
              </svg>
            </button>
            <button type="button" className="story-close" onClick={onClose} aria-label={L.close} title={L.close}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <p className="history-kicker">
            {storyDay(story.starts_at, lang)} · {story.country_name ?? story.country_code}
          </p>
          <h1 className="story-card-title">{story.title}</h1>
          {story.summary && <p className="story-card-summary">{story.summary}</p>}
        </header>

        {/* The tabs */}
        <div className="history-tabs story-card-tabs" role="tablist">
          {(['how', 'why', 'weapons'] as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t && !collapsed}
              className={tab === t && !collapsed ? 'history-tab active' : 'history-tab'}
              onClick={() => {
                setTab(t)
                setCollapsed(false) // a tab clicked on a folded card opens it
              }}
            >
              {L[t]}
            </button>
          ))}
        </div>

        <div className="story-card-body" hidden={collapsed}>
          {/* How it happened: the current step (picture, text) and, on computers, the list of all steps under it */}
          {tab === 'how' &&
            (step ? (
              <div className="dock-how">
                {/* ‹ Step 2 of 5 › (computers also have the list of all steps under the text) */}
                <div className="dock-nav">
                  <button type="button" className="story-btn" disabled={index === 0} onClick={() => onStep(steps[index - 1])} aria-label={L.prev}>
                    {lang === 'ar' ? '›' : '‹'}
                  </button>
                  <span>{L.step(index + 1, steps.length)}</span>
                  <button type="button" className="story-btn dark" disabled={index === steps.length - 1} onClick={() => onStep(steps[index + 1])} aria-label={L.next}>
                    {lang === 'ar' ? '‹' : '›'}
                  </button>
                </div>

                {step.image_id !== null && <img className="dock-img" src={articleImageUrl(step.image_id)} alt="" />}

                <article className="dock-step" aria-live="polite">
                  {/* Number and time on one line, the title under them */}
                  <div className="dock-step-top">
                    <span className="step-num">{index + 1}</span>
                    <span className="dock-step-time">{stepTime(story, step.happens_at)}</span>
                    <h2 className="dock-step-title">{step.title}</h2>
                  </div>
                  {/* key: a new step starts closed */}
                  {step.body && <StepText key={step.id} text={step.body} more={L.more} less={L.less} />}
                  {step.source && (
                    <p className="dock-step-source">
                      {L.source}: <SourceLine text={step.source} />
                    </p>
                  )}
                </article>

                <ol className="dock-steps">
                  {steps.map((s, i) => (
                    <li key={s.id}>
                      <button type="button" className={i === index ? 'active' : undefined} aria-current={i === index ? 'step' : undefined} onClick={() => onStep(s)}>
                        <span className="step-num">{i + 1}</span>
                        <span className="dock-steps-time">{stepTime(story, s.happens_at)}</span>
                        <span className="dock-steps-title">{s.title}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            ) : (
              <p className="story-note">{L.noSteps}</p>
            ))}

          {/* Why it happened, with the story's sources under it */}
          {tab === 'why' && (
            <div className="dock-text">
              {story.why ? (
                // Cleaned by the backend before saving (only safe tags), so it can be shown as HTML
                <div className="article-body story-why" dangerouslySetInnerHTML={{ __html: toEditorHtml(story.why) }} />
              ) : (
                <p className="story-note">{L.noWhy}</p>
              )}
              {story.time_label && (
                <p className="story-note">
                  {L.time} {story.time_label}
                </p>
              )}
              {approximate && <p className="story-note">{L.approx}</p>}
              {sources.length > 0 && (
                <div className="history-sources">
                  <h3>{L.sources}</h3>
                  <ul>
                    {sources.map((s, i) => (
                      <li key={i}>
                        <SourceLine text={s} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Weapons used */}
          {tab === 'weapons' &&
            (story.weapons.length === 0 ? (
              <p className="story-note">{L.noWeapons}</p>
            ) : (
              <ul className="dock-weapons">
                {story.weapons.map((w) => (
                  <li key={w.weapon_id}>
                    <span className="history-weapon-name">{w.name}</span>
                    <span className="history-weapon-meta">
                      {w.type_name} · {w.range_km.toLocaleString()} km
                    </span>
                    {w.note && <span className="history-weapon-note">{w.note}</span>}
                  </li>
                ))}
              </ul>
            ))}
        </div>
      </section>

      {/* ---------- The time bar: alone at the bottom of the map (phones: at the top) ---------- */}
      {timeline}
    </>
  )
}