import type { FeatureCollection } from 'geojson';

// The latest version of one layer, for the public map (GET /api/layers).
export interface MapLayer {
  id: number;
  name: string; // e.g. "Taiz front"
  side_id: number | null; // null = a layer without a side
  side_name: string | null; // "Houthis"; null = no side
  side_color: string; // "#A52714"; grey for a layer without a side
  country_code: string; // "YE" — from the side, or the layer's own country when it has no side
  snapshot_date: string; // "2026-10-24" — the date this version shows
  hidden: boolean; // the admin hid it (only the admin's list has hidden layers)
  geojson: FeatureCollection;
}

// One saved version, for the admin list (GET /api/layers/versions). No geojson: it can be big.
export interface LayerVersion {
  id: number;
  name: string;
  side_id: number | null;
  side_name: string | null;
  side_color: string;
  country_code: string;
  snapshot_date: string;
  shape_count: number;
  hidden: boolean; // the admin hid this layer from the public map
  created_by_username: string;
  note: string | null; // "what changed", written when saving (sql/layer-versions.sql)
  source: VersionSource | null; // how it was made; null = before layer-versions.sql, or the Import map tab
  area_km2: number; // the areas' size added up, in km² (lines and icons count 0)
  updated_at: string; // when it was saved (ISO)
  checked_at: string | null; // when someone last confirmed this layer is still right (same for every version)
}

export type VersionSource = 'drawn' | 'upload' | 'restore';

// Saved with a version: the note and how it was made
export interface VersionMeta {
  note: string | null;
  source: VersionSource;
}

// What the map editor sends: shapes drawn on the map (POST /api/layers).
export interface SaveLayerInput {
  name: string;
  sideId: number | null; // null = no side: then country is needed
  country: string | null; // the country of a layer without a side, e.g. "YE"
  snapshotDate: string; // "YYYY-MM-DD"
  features: unknown[]; // checked and cleaned by utils/shapes.ts before saving
  note: string | null;
}

// What the admin sends to upload a KML/KMZ file: the whole file as one layer, or one layer per folder.
export interface ImportLayerInput {
  file: Buffer;
  fileName: string;
  parts: ImportLayerPart[]; // at least one
  sideId: number | null; // the side of NEW layers; null = no side: then country is needed
  country: string | null; // the country of a new layer without a side, e.g. "YE"
  snapshotDate: string; // "YYYY-MM-DD"
  note: string | null;
}

// One layer of an upload: a folder of the file (its index in GET folders), or the whole file (folder null).
// Parts with the same name are joined into one layer.
export interface ImportLayerPart {
  folder: number | null;
  name: string;
}

// A folder of an uploaded file, before saving (POST /api/layers/import/folders)
export interface UploadFolder {
  index: number; // sent back as ImportLayerPart.folder
  name: string | null; // the folder path, e.g. "Taiz / North"; null = the placemarks outside every folder
  areas: number;
  lines: number;
  icons: number;
}

// What an upload did: one entry per saved layer
export interface ImportLayerResult {
  layers: (SaveLayerResult & { name: string })[];
}

// What a save or upload did.
export interface SaveLayerResult {
  id: number;
  replaced: boolean; // true = a version with the same name + date existed and was overwritten
  areas: number;
  lines: number;
  icons: number; // icons + text labels
}
// ---------- The timeline (‹ date ›) ----------

// A date on which a layer of this country changed (GET /api/layers/dates)
export interface TimelineDate {
  date: string; // "2025-03-10"
  country_code: string; // "YE"
}

// The version of one layer showing on a date (GET /api/layers/at?date=…). Its shapes: GET /api/layers/version/:id?v=stamp
export interface TimelineVersion {
  id: number;
  name: string;
  side_id: number | null;
  side_name: string | null;
  side_color: string;
  country_code: string;
  snapshot_date: string; // the date of this version ("last update")
  stamp: number; // when its shapes last changed (seconds): changes the address when they change
}
