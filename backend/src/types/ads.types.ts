// Ads: units pasted from the ad network (e.g. Adsterra → "GET CODE") and where each one shows.

export const AD_FORMATS = ['popunder', 'social_bar', 'native', 'banner', 'smartlink'] as const;
export type AdFormat = (typeof AD_FORMATS)[number];

export const AD_DEVICES = ['all', 'desktop', 'mobile'] as const;
export type AdDevice = (typeof AD_DEVICES)[number];

// The places on the site. The frontend has the same list (frontend/src/types/ads.ts) with their names.
export const AD_PLACEMENTS = [
  'global', // popunder / social bar: runs once on every page for visitors
  'side_panel', // the map's side panel, above its footer links
  'side_link', // a "Sponsored" link in the side panel's footer (smartlink)
  'map_bottom', // a banner at the bottom of the map (the visitor can close it)
  'article_top', // an article page, under the title
  'article_bottom', // an article page, after the text
  'article_side', // an article page, beside the text on wide screens (160x600, 160x300)
  'article_link', // a "Sponsored" link at the end of an article (smartlink)
  'info_bottom', // the About / Contact / Privacy pages, at the bottom
] as const;
export type AdPlacement = (typeof AD_PLACEMENTS)[number];

// Which places each kind of ad can go in
export const PLACEMENTS_FOR: Record<AdFormat, readonly AdPlacement[]> = {
  popunder: ['global'],
  social_bar: ['global'],
  smartlink: ['side_link', 'article_link'],
  banner: ['side_panel', 'map_bottom', 'article_top', 'article_bottom', 'article_side', 'info_bottom'],
  native: ['side_panel', 'map_bottom', 'article_top', 'article_bottom', 'article_side', 'info_bottom'],
};

// What visitors get (GET /api/ads): only the units that are on
export interface PublicAdUnit {
  id: number;
  format: AdFormat;
  placement: AdPlacement;
  code: string;
  width: number | null;
  height: number | null;
  device: AdDevice;
}

// What the admin sees (GET /api/ads/admin)
export interface AdUnit extends PublicAdUnit {
  name: string;
  enabled: boolean;
  sort: number;
  created_at: string;
  updated_at: string;
}

// What the admin sends to add or change a unit
export interface AdUnitInput {
  name: string;
  format: AdFormat;
  placement: AdPlacement;
  code: string;
  width: number | null;
  height: number | null;
  device: AdDevice;
  enabled: boolean;
  sort: number;
}
