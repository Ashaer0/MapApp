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
