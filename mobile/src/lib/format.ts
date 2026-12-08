import type { Strings, Lang } from './i18n'

// "5 min ago", "3 h ago", or "6 Nov, 17:59" for older ones
export function timeAgo(iso: string, t: Strings, lang: Lang): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (minutes < 1) return t.justNow
  if (minutes < 60) return t.minAgo(minutes)
  if (minutes < 24 * 60) return t.hAgo(Math.round(minutes / 60))
  return dateTime(iso, lang)
}

const locale = (lang: Lang) => (lang === 'ar' ? 'ar' : 'en-GB')

export function dateTime(iso: string, lang: Lang = 'en'): string {
  return new Date(iso).toLocaleString(locale(lang), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function dateLong(iso: string | null, lang: Lang = 'en'): string {
  return iso ? new Date(iso).toLocaleDateString(locale(lang), { day: 'numeric', month: 'long', year: 'numeric' }) : ''
}

// Local time as the admin types it: "2026-12-08 14:30"
export function localInput(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// "2026-12-08 14:30" (local time) → ISO in UTC. null if it isn't a valid date.
export function parseLocalInput(text: string): string | null {
  const m = text.trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/)
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]))
  return isNaN(d.getTime()) ? null : d.toISOString()
}

export const today = () => new Date().toISOString().slice(0, 10)
