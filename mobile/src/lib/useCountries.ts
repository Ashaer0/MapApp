import { useEffect, useState } from 'react'
import { fetchCountries } from '../api/public'
import type { Lang } from './i18n'

// "YE" → "Yemen" / "اليمن", from the backend's list of countries (unknown codes stay as they are)
export function useCountryName(lang: Lang = 'en') {
  const [names, setNames] = useState<Record<string, { en: string; ar: string }>>({})
  useEffect(() => {
    fetchCountries()
      .then((list) => setNames(Object.fromEntries(list.map((c) => [c.code, { en: c.name_en, ar: c.name_ar }]))))
      .catch(() => {})
  }, [])
  return (code: string | null | undefined) => (code ? (names[code]?.[lang] ?? code) : '—')
}

export function useCountries() {
  const [list, setList] = useState<{ code: string; name_en: string; name_ar: string }[]>([])
  useEffect(() => {
    fetchCountries().then(setList).catch(() => {})
  }, [])
  return list
}
