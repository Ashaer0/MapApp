// ORBAT (order of battle): military units of a side, their chain of command (parent) and where they are.

export type UnitType =
  | 'infantry' | 'mechanized' | 'motorized' | 'armor' | 'anti_tank' | 'artillery' | 'rocket_artillery' | 'missile'
  | 'air_defence' | 'recon' | 'engineer' | 'signal' | 'logistics' | 'medical' | 'aviation' | 'helicopter' | 'drone'
  | 'special_forces' | 'marines' | 'naval' | 'militia'

export type Echelon =
  | 'none' | 'team' | 'squad' | 'section' | 'platoon' | 'company' | 'battalion' | 'regiment' | 'brigade' | 'division' | 'corps' | 'army' | 'army_group'

export type Affiliation = 'friend' | 'hostile' | 'neutral' | 'unknown'

export interface OrbatUnit {
  id: number
  side_id: number
  side_name: string
  side_color: string
  country_code: string
  parent_id: number | null
  name: string
  short_name: string | null
  unit_type: UnitType
  echelon: Echelon
  affiliation: Affiliation
  headquarters: boolean
  lng: number | null
  lat: number | null
  commander: string | null
  strength: string | null
  equipment: string | null
  description: string | null
  source: string | null
  sort_order: number
  updated_at: string
}

export interface OrbatUnitInput {
  side_id: number
  parent_id: number | null
  name: string
  short_name: string
  unit_type: UnitType
  echelon: Echelon
  affiliation: Affiliation
  headquarters: boolean
  lng: number | null
  lat: number | null
  commander: string
  strength: string
  equipment: string
  description: string
  source: string
  sort_order: number
}
