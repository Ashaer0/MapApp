// History stories (GET /api/history).
// Times are local times at the place of the event, as text: "2026-01-03T09:00"

import type { ArticleLanguage } from './articles'

export type HistoryStatus = 'draft' | 'published'
export type MoverKind = 'plane' | 'helicopter' | 'drone' | 'ship' | 'vehicle' | 'missile'

// One story in a list (the map labels, the admin list)
export interface HistorySummary {
  id: number
  title: string
  summary: string
  language: ArticleLanguage
  country_code: string
  country_name: string | null
  label_lng: number
  label_lat: number
  starts_at: string
  ends_at: string
  time_label: string // which clock the times use, e.g. "Caracas time"
  cover_image_id: number | null
  status: HistoryStatus
  published_at: string | null
  updated_at: string
  step_count: number // how many steps and movers the story has (for the list cards)
  mover_count: number
}

// Child 1: a step card
export interface HistoryStep {
  id: number
  happens_at: string
  title: string
  body: string
  image_id: number | null
  source: string
  camera_lng: number | null // all three null = the camera doesn't move
  camera_lat: number | null
  camera_zoom: number | null
}

// Child 2: something that moves on the map
export interface HistoryMover {
  id: number
  kind: MoverKind
  label: string
  from_lng: number
  from_lat: number
  to_lng: number
  to_lat: number
  departs_at: string
  arrives_at: string
  approximate: boolean
  weapon_id: number | null
}

// Child 3: a weapon in "Weapons used"
export interface HistoryWeapon {
  weapon_id: number
  note: string
  name: string
  range_km: number
  type_name: string
}

// One whole story: the parent + its 3 children
export interface HistoryEvent extends HistorySummary {
  why: string // cleaned HTML
  sources: string
  steps: HistoryStep[]
  movers: HistoryMover[]
  weapons: HistoryWeapon[]
}

// What the admin form sends: the whole story at once
export interface HistoryInput {
  title: string
  summary: string
  why: string
  language: ArticleLanguage
  country: string
  label_lng: number
  label_lat: number
  starts_at: string
  ends_at: string
  time_label: string
  sources: string
  cover_image_id: number | null
  status: HistoryStatus
  steps: {
    happens_at: string
    title: string
    body: string
    image_id: number | null
    source: string
    camera: { lng: number; lat: number; zoom: number } | null
  }[]
  movers: Omit<HistoryMover, 'id'>[]
  weapons: { weapon_id: number; note: string }[]
}
