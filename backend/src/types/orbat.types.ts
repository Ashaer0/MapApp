// ORBAT (order of battle): military units of a side, their chain of command (parent) and where they are.

export const UNIT_TYPES = [
  'infantry', 'mechanized', 'motorized', 'armor', 'anti_tank', 'artillery', 'rocket_artillery', 'missile',
  'air_defence', 'recon', 'engineer', 'signal', 'logistics', 'medical', 'aviation', 'helicopter', 'drone',
  'special_forces', 'marines', 'naval', 'militia',
] as const;
export type UnitType = (typeof UNIT_TYPES)[number];

export const ECHELONS = [
  'none', 'team', 'squad', 'section', 'platoon', 'company', 'battalion', 'regiment', 'brigade', 'division', 'corps', 'army', 'army_group',
] as const;
export type Echelon = (typeof ECHELONS)[number];

export const AFFILIATIONS = ['friend', 'hostile', 'neutral', 'unknown'] as const;
export type Affiliation = (typeof AFFILIATIONS)[number];

// One unit as the site gets it (GET /api/orbat), with its side
export interface OrbatUnit {
  id: number;
  side_id: number;
  side_name: string;
  side_color: string;
  country_code: string;
  parent_id: number | null;
  name: string;
  short_name: string | null;
  unit_type: UnitType;
  echelon: Echelon;
  affiliation: Affiliation;
  headquarters: boolean;
  lng: number | null;
  lat: number | null;
  commander: string | null;
  strength: string | null;
  equipment: string | null;
  description: string | null;
  source: string | null;
  sort_order: number;
  updated_at: string;
}

export interface OrbatUnitInput {
  sideId: number;
  parentId: number | null;
  name: string;
  shortName: string | null;
  unitType: UnitType;
  echelon: Echelon;
  affiliation: Affiliation;
  headquarters: boolean;
  lng: number | null;
  lat: number | null;
  commander: string | null;
  strength: string | null;
  equipment: string | null;
  description: string | null;
  source: string | null;
  sortOrder: number;
}
