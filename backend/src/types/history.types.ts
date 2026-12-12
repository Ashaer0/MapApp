// History stories: a parent (the story) and 3 children (steps, movers, weapons).
// Times are local times at the place of the event, as text: "2026-01-03T09:00" (no time zone).

export type HistoryStatus = 'draft' | 'published';
export type HistoryLanguage = 'en' | 'ar';
export const MOVER_KINDS = ['plane', 'helicopter', 'drone', 'ship', 'vehicle', 'missile'] as const;
export type MoverKind = (typeof MOVER_KINDS)[number];

// One story in a list (GET /api/history, GET /api/history/admin): enough for the map label and the admin list
export interface HistorySummary {
  id: number;
  title: string;
  summary: string;
  language: HistoryLanguage;
  country_code: string;
  country_name: string | null;
  label_lng: number; // where the gold label sits
  label_lat: number;
  starts_at: string;
  ends_at: string;
  time_label: string;
  cover_image_id: number | null;
  status: HistoryStatus;
  published_at: string | null;
  updated_at: string;
  step_count: number; // how many steps and movers the story has (for the list cards)
  mover_count: number;
}

export interface HistoryStep {
  id: number;
  happens_at: string;
  title: string;
  body: string;
  image_id: number | null;
  source: string;
  camera_lng: number | null; // all three null = the camera doesn't move
  camera_lat: number | null;
  camera_zoom: number | null;
}

export interface HistoryMover {
  id: number;
  kind: MoverKind;
  label: string;
  from_lng: number;
  from_lat: number;
  to_lng: number;
  to_lat: number;
  departs_at: string;
  arrives_at: string;
  approximate: boolean;
  weapon_id: number | null;
}

export interface HistoryWeapon {
  weapon_id: number;
  note: string;
  name: string; // from the weapons table
  range_km: number;
  type_name: string;
}

// One whole story (GET /api/history/:id): the parent + its 3 children
export interface HistoryEvent extends HistorySummary {
  why: string; // cleaned HTML
  sources: string;
  steps: HistoryStep[];
  movers: HistoryMover[];
  weapons: HistoryWeapon[];
}

// What the admin sends to add or change a story: the whole story at once, children included
export interface HistoryInput {
  title: string;
  summary: string;
  why: string;
  language: HistoryLanguage;
  countryCode: string;
  labelLng: number;
  labelLat: number;
  startsAt: string;
  endsAt: string;
  timeLabel: string;
  sources: string;
  coverImageId: number | null;
  status: HistoryStatus;
  steps: HistoryStepInput[];
  movers: HistoryMoverInput[];
  weapons: { weaponId: number; note: string }[];
}

export interface HistoryStepInput {
  happensAt: string;
  title: string;
  body: string;
  imageId: number | null;
  source: string;
  camera: { lng: number; lat: number; zoom: number } | null;
}

export interface HistoryMoverInput {
  kind: MoverKind;
  label: string;
  fromLng: number;
  fromLat: number;
  toLng: number;
  toLat: number;
  departsAt: string;
  arrivesAt: string;
  approximate: boolean;
  weaponId: number | null;
}