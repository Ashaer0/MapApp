// Frontline / area layers and the sides of each conflict (GET /api/sides, /api/layers).

import type { Feature, FeatureCollection } from 'geojson'

// One side of a conflict in a country, e.g. Yemen → Houthis (GET /api/sides).
export interface Side {
  id: number
  country_code: string // "YE"
  name: string // "Houthis"
  color: string // "#A52714" — legend dot + the editor's default color
}

// A layer without a side: a stand-in "side" for the editor (id 0), grey, in the layer's country
export const NO_SIDE_COLOR = '#64748b'
export const noSide = (country: string): Side => ({ id: 0, country_code: country, name: 'No side', color: NO_SIDE_COLOR })

// What the admin sends to create a side (POST /api/sides).
export interface NewSide {
  country: string // 2 letters
  name: string
  color: string // "#RRGGBB"
}

// The newest version of one layer (GET /api/layers).
export interface MapLayer {
  id: number
  name: string // e.g. "Taiz front"
  side_id: number | null // null = a layer without a side
  side_name: string | null // "Houthis"; null = no side
  side_color: string // "#A52714"; grey for a layer without a side
  country_code: string // "YE" — from the side, or the layer's own country when it has no side
  snapshot_date: string // "2026-10-24"
  hidden?: boolean // the admin hid it from the public map (only in the admin's list)
  geojson: FeatureCollection
}

// One saved version, for the admin list (GET /api/layers/versions).
export interface LayerVersion {
  id: number
  name: string
  side_id: number | null
  side_name: string | null
  side_color: string
  country_code: string
  snapshot_date: string
  shape_count: number
  hidden: boolean // the admin hid this layer from the public map
  created_by_username: string
  note: string | null // "what changed", written when saving
  source: 'drawn' | 'upload' | 'restore' | null // how it was made; null = older, or the Import map tab
  area_km2: number // the areas added up, in km²
  updated_at: string // when it was saved
  checked_at: string | null // when someone last confirmed the layer is still right
}

// What the admin sends to upload a file: the whole file as one layer (name), or one layer per folder (layers).
export interface LayerImportInput {
  file: File
  name?: string
  layers?: { folder: number; name: string }[] // folder = UploadFolder.index
  sideId: number | null // null = no side: then country is sent
  country: string // "YE": the country of a layer without a side
  date: string // "YYYY-MM-DD"
  note?: string
}

// What the map editor sends (POST /api/layers).
export interface SaveLayerInput {
  name: string
  side_id: number | null // null = no side: then country is needed
  country?: string // "YE": the country of a layer without a side
  date: string // "YYYY-MM-DD"
  features: Feature[]
  note?: string // "what changed", optional
}

// What a save or upload did (POST /api/layers and /api/layers/import).
export interface SaveLayerResult {
  id: number
  replaced: boolean // same name + date existed → it was overwritten
  areas: number
  lines: number
  icons: number // icons + text labels
}

// A folder of a file about to be uploaded (POST /api/layers/import/folders)
export interface UploadFolder {
  index: number
  name: string | null // "Taiz / North"; null = the placemarks outside every folder
  areas: number
  lines: number
  icons: number
}

// What an upload did: one entry per saved layer (POST /api/layers/import)
export interface LayerImportResult {
  layers: (SaveLayerResult & { name: string })[]
}

// ---------- The timeline (‹ date ›) ----------

// A date on which a layer of this country changed (GET /api/layers/dates)
export interface TimelineDate {
  date: string // "2025-03-10"
  country_code: string // "YE"
}

// The version of one layer showing on a date (GET /api/layers/at?date=…). Its shapes: fetchLayerVersion()
export interface TimelineVersion {
  id: number
  name: string
  side_id: number | null
  side_name: string | null
  side_color: string
  country_code: string
  snapshot_date: string // the date of this version ("last update")
  stamp: number // when its shapes last changed: part of the address, so a changed version is fetched again
}
