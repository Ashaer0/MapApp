// English / Arabic for the public screens (the admin screens are in English, like the website's admin page).
// The choice is saved on the phone. Arabic screens read right to left.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import * as SecureStore from 'expo-secure-store'

export type Lang = 'en' | 'ar'

const STRINGS = {
  en: {
    map: 'Map',
    news: 'News',
    events: 'Events',
    articles: 'Articles',
    more: 'More',
    allCountries: 'All countries',
    loading: 'Loading…',
    loadFailed: 'Could not load. Pull down to try again.',
    noNews: 'No news in the last day.',
    noNewsIn: (c: string) => `No news about ${c} in the last day.`,
    latestNews: 'Latest news',
    latestFrom: (c: string) => `Latest from ${c}`,
    noEvents: 'No events here yet.',
    confirmedEvents: 'Confirmed events',
    noArticles: 'No articles yet.',
    articleMissing: 'This article does not exist or is no longer published.',
    both: 'Both',
    justNow: 'just now',
    minAgo: (n: number) => `${n} min ago`,
    hAgo: (n: number) => `${n} h ago`,
    layers: 'Layers',
    weapons: 'Weapons',
    airDefence: 'Air defence',
    group: 'Group',
    showOnMap: 'Show on map',
    tapToPlace: (name: string) => `Tap the map to place ${name}`,
    cancel: 'Cancel',
    close: 'Close',
    clearAll: 'Clear all',
    reachFromBorder: (c: string) => `Reach from ${c}'s border`,
    noBorder: 'There is no border shape for this country.',
    reaches: (km: string) => `Reaches about ${km} km`,
    estimates: 'Ranges are public estimates and can be wrong.',
    source: (s: string) => `Source: ${s}`,
    noSource: 'No source given for this range',
    sites: (n: number) => `${n} ${n === 1 ? 'site' : 'sites'}`,
    frontlinesAsOf: (d: string) => `Frontlines as of ${d}. Areas are approximate and change often.`,
    chooseCountry: 'Choose a country to see its frontlines.',
    noFrontlines: 'No frontlines drawn for this country yet.',
    showAll: 'Show all',
    language: 'Language',
    about: 'About',
    contact: 'Contact',
    privacy: 'Privacy',
    admin: 'Admin',
    adminHint: 'For the w3map team: manage events, bases, news and articles.',
    notSafety: 'Do not use this map to make decisions about your safety. Follow your civil defence.',
    target: (n: string) => `Target: ${n}`,
    pickWeapon: 'Pick a weapon, then tap the map to see how far it reaches.',
    pickSystem: 'Pick a system to see where its sites cover.',
    noWeapons: 'No weapons for this country yet.',
    countriesWithWeapons: 'Choose a country:',
    sirens: 'Sirens',
    rockets: 'Rockets',
    drones: 'Drones',
    sides: 'Sides',
    onTheMap: 'On the map',
  },
  ar: {
    map: 'الخريطة',
    news: 'الأخبار',
    events: 'الأحداث',
    articles: 'مقالات',
    more: 'المزيد',
    allCountries: 'كل الدول',
    loading: 'جارٍ التحميل…',
    loadFailed: 'تعذّر التحميل. اسحب للأسفل لإعادة المحاولة.',
    noNews: 'لا أخبار خلال اليوم الأخير.',
    noNewsIn: (c: string) => `لا أخبار عن ${c} خلال اليوم الأخير.`,
    latestNews: 'آخر الأخبار',
    latestFrom: (c: string) => `آخر الأخبار من ${c}`,
    noEvents: 'لا أحداث هنا بعد.',
    confirmedEvents: 'الأحداث المؤكدة',
    noArticles: 'لا توجد مقالات بعد.',
    articleMissing: 'هذا المقال غير موجود أو لم يعد منشورًا.',
    both: 'الكل',
    justNow: 'الآن',
    minAgo: (n: number) => `قبل ${n} د`,
    hAgo: (n: number) => `قبل ${n} س`,
    layers: 'الطبقات',
    weapons: 'الأسلحة',
    airDefence: 'الدفاع الجوي',
    group: 'تجميع',
    showOnMap: 'عرض على الخريطة',
    tapToPlace: (name: string) => `اضغط على الخريطة لوضع ${name}`,
    cancel: 'إلغاء',
    close: 'إغلاق',
    clearAll: 'مسح الكل',
    reachFromBorder: (c: string) => `المدى من حدود ${c}`,
    noBorder: 'لا يوجد شكل لحدود هذه الدولة.',
    reaches: (km: string) => `يصل إلى نحو ${km} كم`,
    estimates: 'المديات تقديرات علنية وقد تكون خاطئة.',
    source: (s: string) => `المصدر: ${s}`,
    noSource: 'لا مصدر لهذا المدى',
    sites: (n: number) => `${n} موقع`,
    frontlinesAsOf: (d: string) => `خطوط الجبهات حتى ${d}. المناطق تقريبية وتتغير كثيرًا.`,
    chooseCountry: 'اختر دولة لرؤية خطوط الجبهات فيها.',
    noFrontlines: 'لم تُرسم خطوط جبهات لهذه الدولة بعد.',
    showAll: 'إظهار الكل',
    language: 'اللغة',
    about: 'من نحن',
    contact: 'تواصل معنا',
    privacy: 'الخصوصية',
    admin: 'الإدارة',
    adminHint: 'لفريق w3map: إدارة الأحداث والقواعد والأخبار والمقالات.',
    notSafety: 'لا تعتمد على هذه الخريطة في قرارات تخص سلامتك. اتبع تعليمات الدفاع المدني.',
    target: (n: string) => `الهدف: ${n}`,
    pickWeapon: 'اختر سلاحًا ثم اضغط على الخريطة لرؤية مداه.',
    pickSystem: 'اختر منظومة لرؤية المناطق التي تغطيها مواقعها.',
    noWeapons: 'لا أسلحة لهذه الدولة بعد.',
    countriesWithWeapons: 'اختر دولة:',
    sirens: 'صفارات الإنذار',
    rockets: 'صواريخ',
    drones: 'مسيّرات',
    sides: 'الأطراف',
    onTheMap: 'على الخريطة',
  },
}

export type Strings = (typeof STRINGS)['en']

const KEY = 'lang'
const LangContext = createContext<{ lang: Lang; t: Strings; setLang: (l: Lang) => void; rtl: boolean }>({
  lang: 'ar',
  t: STRINGS.ar,
  setLang: () => {},
  rtl: true,
})

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('ar') // most visitors read Arabic

  useEffect(() => {
    SecureStore.getItemAsync(KEY)
      .then((saved) => (saved === 'en' || saved === 'ar') && setLangState(saved))
      .catch(() => {})
  }, [])

  function setLang(l: Lang) {
    setLangState(l)
    SecureStore.setItemAsync(KEY, l).catch(() => {})
  }

  return <LangContext.Provider value={{ lang, t: STRINGS[lang], setLang, rtl: lang === 'ar' }}>{children}</LangContext.Provider>
}

export const useLang = () => useContext(LangContext)
