import { siFacebook, siInstagram, siTelegram, siTiktok, siX, siYoutube } from 'simple-icons'
import type { SocialSite } from './api'

// The social sites a map maker can show on their profile, with their icons (simple-icons, CC0)
export type Icon = { path: string; hex: string; title: string }
const GLOBE: Icon = {
  title: 'Website',
  hex: '60646C',
  path: 'M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24Zm7.9 7h-3.3a18 18 0 0 0-1.5-4.4A10 10 0 0 1 19.9 7ZM12 2c.9 1.2 1.7 3 2.2 5H9.8c.5-2 1.3-3.8 2.2-5ZM2.3 14a10 10 0 0 1 0-4h3.8a20 20 0 0 0 0 4H2.3Zm.8 3h3.3c.4 1.6.9 3.1 1.5 4.4A10 10 0 0 1 3.1 17Zm3.3-10H3.1a10 10 0 0 1 4.8-4.4C7.3 3.9 6.8 5.4 6.4 7ZM12 22c-.9-1.2-1.7-3-2.2-5h4.4c-.5 2-1.3 3.8-2.2 5Zm2.6-7H9.4a18 18 0 0 1 0-6h5.2a18 18 0 0 1 0 6Zm.5 6.4c.6-1.3 1.1-2.8 1.5-4.4h3.3a10 10 0 0 1-4.8 4.4Zm2.8-6.4a20 20 0 0 0 0-4h3.8a10 10 0 0 1 0 4h-3.8Z',
}

export const SITE_INFO: Record<SocialSite, { label: string; icon: Icon; placeholder: string }> = {
  x: { label: 'X', icon: siX, placeholder: '@name or x.com/name' },
  instagram: { label: 'Instagram', icon: siInstagram, placeholder: '@name' },
  telegram: { label: 'Telegram', icon: siTelegram, placeholder: '@channel or t.me/…' },
  youtube: { label: 'YouTube', icon: siYoutube, placeholder: '@channel' },
  facebook: { label: 'Facebook', icon: siFacebook, placeholder: 'facebook.com/…' },
  tiktok: { label: 'TikTok', icon: siTiktok, placeholder: '@name' },
  website: { label: 'Website', icon: GLOBE, placeholder: 'example.com' },
}

