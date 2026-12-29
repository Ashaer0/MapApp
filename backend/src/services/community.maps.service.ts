import { randomBytes } from 'node:crypto';
import * as repo from '../repositories/community.repository';
import type { MapInput } from '../types/community.types';
import { cleanShapes } from '../utils/shapes';
import { AppError } from '../utils/AppError';

const MAX_MAPS = 200; // per mapper

// A random link like "k3Xp9QaZ2m": 10 letters/digits, about 60 bits, so nobody can guess other people's links
function newSlug(): string {
  const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return [...randomBytes(10)].map((b) => chars[b % chars.length]).join('');
}

// The shapes are cleaned like the admin's frontlines: only the properties the map uses, valid coordinates, at most 5000
function clean(input: MapInput) {
  const shapes = cleanShapes(input.features);
  return { type: 'FeatureCollection' as const, features: shapes.features };
}

export const myMaps = (mapperId: number) => repo.findMyMaps(mapperId);

export async function myMap(mapperId: number, id: number) {
  const map = await repo.findMyMap(mapperId, id);
  if (!map) throw AppError.notFound('Map not found');
  return map;
}

export async function createMap(mapperId: number, input: MapInput) {
  if ((await repo.countMyMaps(mapperId)) >= MAX_MAPS) throw AppError.badRequest(`You can have up to ${MAX_MAPS} maps. Delete some first.`);
  const geojson = clean(input);
  for (let tries = 0; ; tries++) {
    try {
      const id = await repo.insertMap(mapperId, newSlug(), input, geojson);
      return repo.findMyMap(mapperId, id);
    } catch (err: any) {
      if (err?.code !== '23505' || tries >= 3) throw err; // 23505 = the same link already exists: try another one
    }
  }
}

export async function updateMap(mapperId: number, id: number, input: MapInput) {
  if (!(await repo.updateMap(mapperId, id, input, clean(input)))) throw AppError.notFound('Map not found');
  return repo.findMyMap(mapperId, id);
}

export async function deleteMap(mapperId: number, id: number) {
  if (!(await repo.deleteMap(mapperId, id))) throw AppError.notFound('Map not found');
}

export async function sharedMap(slug: string) {
  const map = await repo.findBySlug(slug);
  if (!map) throw AppError.notFound('This map does not exist, or is not shared anymore');
  return map;
}

export const gallery = repo.findGallery;

export async function profile(username: string) {
  const mapper = await repo.findPublicMapper(username);
  if (!mapper) throw AppError.notFound('This map maker does not exist');
  return { mapper, maps: await repo.findPublicMapsOf(username) };
}

// Copy a map (اقتباس): a new draft for this map maker with the same shapes, crediting the original.
// Allowed for maps shared with a link or in the gallery whose maker allows copies, and always for one's own maps.
export async function copyMap(mapperId: number, slug: string) {
  const source = await repo.findForCopy(slug, mapperId);
  if (!source) throw AppError.notFound('This map does not exist, or is not shared anymore');
  const own = source.mapper_id === mapperId;
  if (!own && !source.allow_copy) throw AppError.forbidden('The maker of this map does not allow copies');
  if ((await repo.countMyMaps(mapperId)) >= MAX_MAPS) throw AppError.badRequest(`You can have up to ${MAX_MAPS} maps. Delete some first.`);

  const input: MapInput = {
    title: source.title.slice(0, 120),
    description: source.description,
    features: source.geojson.features,
    centerLng: source.center_lng,
    centerLat: source.center_lat,
    zoom: source.zoom,
    basemap: source.basemap,
    visibility: 'draft',
    allowCopy: true,
    siteData: null,
  };
  // Credit the map copied, or keep the credit of one's own copy (copying one's own map is a duplicate)
  const basedOn = own && source.based_on ? source.based_on : { slug: source.slug, title: source.title, username: source.username, display_name: source.display_name, at: new Date().toISOString() };
  const copy = { from: source.id, basedOn, siteData: source.site_data };
  for (let tries = 0; ; tries++) {
    try {
      const id = await repo.insertMap(mapperId, newSlug(), input, source.geojson, copy);
      return repo.findMyMap(mapperId, id);
    } catch (err: any) {
      if (err?.code !== '23505' || tries >= 3) throw err;
    }
  }
}
