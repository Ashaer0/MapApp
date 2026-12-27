import { useEffect, useState } from 'react'
import { siFacebook, siGoogle, siReddit, siTelegram, siWhatsapp, siX } from 'simple-icons'
import { fetchProviders, mapLink, oauthStartUrl, type Provider, type SocialSite, type Socials } from './api'
import { SITE_INFO, type Icon } from './socialSites'

export function BrandIcon({ icon, size = 16, color }: { icon: Icon; size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill={color ?? 'currentColor'}>
      <path d={icon.path} />
    </svg>
  )
}

// The row of a map maker's accounts on their profile
export function SocialLinks({ socials, xVerified }: { socials: Socials; xVerified?: boolean }) {
  const sites = (Object.keys(SITE_INFO) as SocialSite[]).filter((s) => socials[s])
  if (!sites.length) return null
  return (
    <div className="cm-socials">
      {sites.map((s) => (
        <a key={s} href={socials[s]} target="_blank" rel="noopener noreferrer nofollow ugc" className="cm-social" title={SITE_INFO[s].label}>
          <BrandIcon icon={SITE_INFO[s].icon} />
          <span>{SITE_INFO[s].label}</span>
          {s === 'x' && xVerified && (
            <span className="cm-verified" title="They logged in with this X account">
              ✓
            </span>
          )}
        </a>
      ))}
    </div>
  )
}

// "Continue with Google / X" (only the ones set up on the server)
export function OAuthButtons({ label }: { label: string }) {
  const [providers, setProviders] = useState<Provider[]>([])
  useEffect(() => {
    fetchProviders()
      .then(setProviders)
      .catch(() => setProviders([]))
  }, [])
  if (!providers.length) return null
  return (
    <div className="cm-oauth">
      {providers.map((p) => (
        <a key={p} className={`cm-btn cm-wide cm-oauth-${p}`} href={oauthStartUrl(p)}>
          <BrandIcon icon={p === 'google' ? siGoogle : siX} color={p === 'google' ? `#${siGoogle.hex}` : undefined} />
          {label} {p === 'google' ? 'Google' : 'X'}
        </a>
      ))}
      <div className="cm-or">
        <span>or with your email</span>
      </div>
    </div>
  )
}

// Share a map on X, Facebook, Telegram, WhatsApp, Reddit, or with the phone's own share menu
export function ShareButtons({ slug, title }: { slug: string; title: string }) {
  const [copied, setCopied] = useState(false)
  const url = mapLink(slug)
  const u = encodeURIComponent(url)
  const t = encodeURIComponent(title)
  const sites: { name: string; icon: Icon; href: string }[] = [
    { name: 'X', icon: siX, href: `https://x.com/intent/post?url=${u}&text=${t}` },
    { name: 'Facebook', icon: siFacebook, href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
    { name: 'Telegram', icon: siTelegram, href: `https://t.me/share/url?url=${u}&text=${t}` },
    { name: 'WhatsApp', icon: siWhatsapp, href: `https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}` },
    { name: 'Reddit', icon: siReddit, href: `https://www.reddit.com/submit?url=${u}&title=${t}` },
  ]
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  return (
    <div className="cm-share-row">
      {sites.map((s) => (
        <a key={s.name} className="cm-share-btn" href={s.href} target="_blank" rel="noopener noreferrer" title={`Share on ${s.name}`} style={{ color: `#${s.icon.hex}` }}>
          <BrandIcon icon={s.icon} size={18} />
        </a>
      ))}
      {canShare && (
        <button type="button" className="cm-share-btn" title="Share…" onClick={() => navigator.share({ title, url }).catch(() => {})}>
          ⤴
        </button>
      )}
      <button type="button" className="cm-btn cm-btn-small" onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true))}>
        {copied ? 'Copied ✓' : 'Copy link'}
      </button>
    </div>
  )
}
