// Ads: the public list (read once per page load) and the admin's tools.
import { api } from './client'
import type { AdFormat, AdPlacement, AdUnit, AdUnitInput, PublicAdUnit } from '../types'

// ---------- Visitors ----------

// Every ad slot on the page asks for the list: it is downloaded once and shared
let ads: Promise<PublicAdUnit[]> | null = null
export function fetchAds(): Promise<PublicAdUnit[]> {
  ads ??= api
    .get<PublicAdUnit[]>('/ads')
    .then((r) => r.data)
    .catch(() => []) // no ads is fine: the site works the same
  return ads
}

// ---------- Admin ----------

export async function fetchAdminAds(): Promise<AdUnit[]> {
  return (await api.get<AdUnit[]>('/ads/admin')).data
}
export async function createAd(input: AdUnitInput): Promise<AdUnit> {
  return (await api.post<AdUnit>('/ads', input)).data
}
export async function updateAd(id: number, input: AdUnitInput): Promise<AdUnit> {
  return (await api.put<AdUnit>(`/ads/${id}`, input)).data
}
export async function setAdEnabled(id: number, enabled: boolean): Promise<void> {
  await api.patch(`/ads/${id}/enabled`, { enabled })
}
export async function deleteAd(id: number): Promise<void> {
  await api.delete(`/ads/${id}`)
}

// ---------- Names for the admin page ----------

export const FORMAT_LABELS: Record<AdFormat, string> = {
  popunder: 'Popunder',
  social_bar: 'Social Bar',
  native: 'Native Banner',
  banner: 'Banner',
  smartlink: 'Smartlink',
}

export const PLACEMENT_LABELS: Record<AdPlacement, string> = {
  global: 'Every page (runs in the background)',
  side_panel: 'Map: side panel, above the links',
  side_link: 'Map: "Sponsored" link in the side panel',
  map_bottom: 'Map: bottom of the map (can be closed)',
  article_top: 'Article: under the title',
  article_bottom: 'Article: after the text',
  article_side: 'Article: beside the text (wide screens)',
  article_link: 'Article: "Sponsored" link at the end',
  info_bottom: 'About / Contact / Privacy: bottom',
}

// Which places each kind of ad can go in (the backend checks it too)
const SLOTS: AdPlacement[] = ['side_panel', 'map_bottom', 'article_top', 'article_bottom', 'article_side', 'info_bottom']
export const PLACEMENTS_FOR: Record<AdFormat, AdPlacement[]> = {
  popunder: ['global'],
  social_bar: ['global'],
  smartlink: ['side_link', 'article_link'],
  banner: SLOTS,
  native: SLOTS,
}

// Reading a pasted code: what kind of ad it is and its size, so the admin fills in less.
// Adsterra banners set atOptions = { 'width': 300, 'height': 250, ... }; native banners have a "container-…" div.
export function guessFromCode(code: string): { format?: AdFormat; width?: number; height?: number } {
  const text = code.trim()
  if (/^https?:\/\/\S+$/i.test(text)) return { format: 'smartlink' }
  const width = text.match(/['"]?width['"]?\s*:\s*(\d+)/i)
  const height = text.match(/['"]?height['"]?\s*:\s*(\d+)/i)
  if (/atOptions/.test(text) && width && height) return { format: 'banner', width: Number(width[1]), height: Number(height[1]) }
  if (/id=["']container-/i.test(text)) return { format: 'native' }
  return {}
}
