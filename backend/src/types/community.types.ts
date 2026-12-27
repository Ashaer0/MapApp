// Community: map makers (mappers) and the maps they draw and publish.
import type { FeatureCollection } from 'geojson';

export const VISIBILITIES = ['draft', 'unlisted', 'public'] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const BASEMAPS = ['satellite', 'streets'] as const;
export type Basemap = (typeof BASEMAPS)[number];

// What a mapper sees about themselves
export interface MapperMe {
  id: number;
  email: string | null; // empty for an account made with X
  username: string;
  display_name: string | null;
  bio: string | null;
  socials: Record<string, string>;
  has_password: boolean; // false for an account made with Google / X: they set one without the "current password"
  identities: { provider: Provider; handle: string | null }[];
  created_at: string;
}

export const PROVIDERS = ['google', 'x'] as const;
export type Provider = (typeof PROVIDERS)[number];

// What everyone sees about a mapper (never the email)
export interface MapperPublic {
  username: string;
  display_name: string | null;
  bio: string | null;
  socials: Record<string, string>;
  x_verified: boolean; // their X link is the X account they linked (logged in with)
  created_at: string;
}

export interface MapperAuthRow {
  id: number;
  email: string | null;
  username: string;
  password_hash: string | null;
  email_verified_at: string | null;
  disabled: boolean;
  token_version: number;
}

// One map in a list (no shapes): the gallery, a profile, "My maps"
export interface MapSummary {
  id: number;
  slug: string;
  title: string;
  description: string | null;
  shape_count: number;
  visibility: Visibility;
  hidden_by_admin: boolean;
  views: number;
  published_at: string | null;
  updated_at: string;
  username: string;
  display_name: string | null;
  preview: FeatureCollection | null; // a light copy of the shapes for the card's little drawing
}

// One map with everything (the viewer and the editor)
export interface MapFull extends MapSummary {
  geojson: FeatureCollection;
  center_lng: number | null;
  center_lat: number | null;
  zoom: number | null;
  basemap: Basemap;
}

export interface MapInput {
  title: string;
  description: string | null;
  features: FeatureCollection['features'];
  centerLng: number | null;
  centerLat: number | null;
  zoom: number | null;
  basemap: Basemap;
  visibility: Visibility;
}
