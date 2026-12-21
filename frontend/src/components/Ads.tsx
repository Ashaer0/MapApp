// Showing the ads the admin set up (admin page → Ads tab).
//   <AdSlot placement="article_top" />  → the banners / native banners / smartlinks of that place
//   <GlobalAds />                       → popunders and social bars: added to the page once
import { useEffect, useRef, useState } from 'react'
import { fetchAds } from '../api/ads'
import type { AdPlacement, PublicAdUnit } from '../types'

const MOBILE = '(max-width: 767px)'

function forThisDevice(ad: PublicAdUnit): boolean {
  if (ad.device === 'all') return true
  const mobile = window.matchMedia(MOBILE).matches
  return ad.device === 'mobile' ? mobile : !mobile
}

function useAds(placement: AdPlacement): PublicAdUnit[] {
  const [list, setList] = useState<PublicAdUnit[]>([])
  useEffect(() => {
    let alive = true
    fetchAds().then((all) => alive && setList(all.filter((a) => a.placement === placement && forThisDevice(a))))
    return () => {
      alive = false
    }
  }, [placement])
  return list
}

// Puts HTML with <script> tags into an element. Scripts added with innerHTML don't run,
// so each one is made again as a new <script> (same attributes, same text): those run.
function injectHtml(target: HTMLElement, html: string) {
  const holder = document.createElement('div')
  holder.innerHTML = html
  for (const old of [...holder.querySelectorAll('script')]) {
    const s = document.createElement('script')
    for (const a of old.attributes) s.setAttribute(a.name, a.value)
    s.text = old.text
    old.replaceWith(s)
  }
  target.append(...holder.childNodes)
}

// A banner runs in its own small page (an iframe), so its code (often document.write) can't touch ours.
// sandbox: it may run scripts and open the advertiser's page, but it can't read the site or its login.
export function BannerFrame({ code, width, height }: { code: string; width: number; height: number }) {
  return (
    <iframe
      className="ad-frame"
      title="Advertisement"
      width={width}
      height={height}
      scrolling="no"
      sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation"
      srcDoc={`<!doctype html><html><head><meta charset="utf-8"><base target="_blank"></head><body style="margin:0;overflow:hidden">${code}</body></html>`}
    />
  )
}

// A native banner adds itself next to its script, at the size of the place: it goes in the page itself
function NativeAd({ code }: { code: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = ref.current
    if (!box) return
    injectHtml(box, code)
    return () => {
      box.innerHTML = ''
    }
  }, [code])
  return <div ref={ref} className="ad-native" />
}

function AdView({ ad }: { ad: PublicAdUnit }) {
  if (ad.format === 'banner' && ad.width && ad.height) return <BannerFrame code={ad.code} width={ad.width} height={ad.height} />
  if (ad.format === 'native') return <NativeAd code={ad.code} />
  return null
}

const SPONSORED = { en: 'Sponsored', ar: 'إعلان' }

// The ads of one place. Nothing at all (no empty box) when that place has none.
export function AdSlot({ placement, className = '', lang = 'en' }: { placement: AdPlacement; className?: string; lang?: 'en' | 'ar' }) {
  const ads = useAds(placement)
  if (ads.length === 0) return null

  // Smartlinks are plain links: "Sponsored"
  if (ads.every((a) => a.format === 'smartlink')) {
    return (
      <>
        {ads.map((a) => (
          <a key={a.id} className={`ad-link ${className}`} href={a.code} target="_blank" rel="sponsored noopener noreferrer">
            {SPONSORED[lang]}
          </a>
        ))}
      </>
    )
  }

  return (
    <div className={`ad-slot ad-${placement} ${className}`} aria-label="Advertisement">
      {ads.map((a) => (
        <AdView key={a.id} ad={a} />
      ))}
    </div>
  )
}

// The banner at the bottom of the map: the visitor can close it (until the page is opened again)
export function MapBottomAd() {
  const [closed, setClosed] = useState(false)
  const ads = useAds('map_bottom')
  if (closed || ads.length === 0) return null
  return (
    <div className="ad-map-bottom">
      <button type="button" className="ad-close" aria-label="Close the ad" onClick={() => setClosed(true)}>
        ×
      </button>
      {ads.map((a) => (
        <AdView key={a.id} ad={a} />
      ))}
    </div>
  )
}

// Popunders and social bars: their scripts are added to the page once, and work by themselves
let globalDone = false
export function GlobalAds() {
  useEffect(() => {
    if (globalDone) return
    globalDone = true
    fetchAds().then((all) => {
      for (const ad of all) {
        if (ad.placement === 'global' && forThisDevice(ad)) injectHtml(document.body, ad.code)
      }
    })
  }, [])
  return null
}
