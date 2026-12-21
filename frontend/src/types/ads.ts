// Ads: units pasted from the ad network (e.g. Adsterra → "GET CODE") and where each one shows.
// The same lists as the backend (backend/src/types/ads.types.ts).

export type AdFormat = 'popunder' | 'social_bar' | 'native' | 'banner' | 'smartlink'
export type AdDevice = 'all' | 'desktop' | 'mobile'
export type AdPlacement =
  | 'global'
  | 'side_panel'
  | 'side_link'
  | 'map_bottom'
  | 'article_top'
  | 'article_bottom'
  | 'article_side'
  | 'article_link'
  | 'info_bottom'

// What visitors get (GET /api/ads)
export interface PublicAdUnit {
  id: number
  format: AdFormat
  placement: AdPlacement
  code: string
  width: number | null
  height: number | null
  device: AdDevice
}

// What the admin sees (GET /api/ads/admin)
export interface AdUnit extends PublicAdUnit {
  name: string
  enabled: boolean
  sort: number
  created_at: string
  updated_at: string
}

export type AdUnitInput = Omit<AdUnit, 'id' | 'created_at' | 'updated_at'>
