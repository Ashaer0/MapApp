import * as layersRepository from '../repositories/layers.repository';
import * as sidesRepository from '../repositories/sides.repository';
import type { Feature } from 'geojson';
import type { ImportLayerInput, ImportLayerResult, SaveLayerInput, SaveLayerResult, UploadFolder, VersionMeta } from '../types/layers.types';
import { AppError } from '../utils/AppError';
import { createHash } from 'node:crypto';
import { db } from '../config/db';
import { NO_FOLDER, readFolders, readKmlShapes } from '../utils/kml';
import { fileIcons } from './fileIcons.service';
import { cleanShapes, type CleanShapes } from '../utils/shapes';

// ---------- The public map's layers, kept in memory ----------
// Every visitor gets the same layers, so they are read from the database ONCE and kept here as JSON text,
// with its ETag (a fingerprint of the text: the browser sends it back to ask "did it change?").
// clearLayersCache() empties it whenever an admin changes a layer, so the next visitor gets the new version.
// We keep the Promise (not the result): if 50 visitors arrive at once, they all wait for the same one read.
interface LayersCache {
  json: string;
  etag: string;
}
let cache: Promise<LayersCache> | null = null;

async function buildCache(): Promise<LayersCache> {
  const json = JSON.stringify(await layersRepository.findLatest()); // public map: without the hidden layers
  const etag = `"${createHash('sha1').update(json).digest('base64')}"`;
  return { json, etag };
}

export function getLatestLayersCached(): Promise<LayersCache> {
  if (cache === null) {
    const building = buildCache();
    cache = building;
    // A failed read is not kept: the next visitor tries the database again
    building.catch(() => {
      if (cache === building) cache = null;
    });
  }
  return cache;
}

// Called after every change to a layer (save, import, delete, hide / show)
export function clearLayersCache() {
  cache = null;
}

// The admin's map editor: every layer, hidden ones too (to list them, show them again, or edit them)
export async function getAllLatestLayers() {
  return layersRepository.findLatest(true);
}

export async function getLayerVersions() {
  return layersRepository.findVersions();
}

// The folders of an uploaded file, with what each would save. Nothing is saved.
// Folders with nothing drawable (e.g. only a note) are left out.
export function readUploadFolders(file: Buffer, fileName: string): UploadFolder[] {
  const folders = readFolders(file, fileName);
  if (folders.length === 0) throw AppError.badRequest('No shapes found. Is this a valid KML/KMZ file?');
  return folders
    .map((folder, index) => {
      const { areas, lines, icons } = cleanShapes(folder.placemarks);
      return { index, name: folder.name === NO_FOLDER ? null : folder.name, areas, lines, icons };
    })
    .filter((f) => f.areas + f.lines + f.icons > 0);
}

// Uploaded KML/KMZ file → one version of each layer: the whole file, or one layer per folder.
// Everything is checked first, then saved in ONE transaction (all or nothing).
export async function importLayer(input: ImportLayerInput, adminId: number): Promise<ImportLayerResult> {
  if (input.parts.length === 0) throw AppError.badRequest('Choose at least one folder');
  const folders = input.parts.some((p) => p.folder !== null) ? readFolders(input.file, input.fileName) : [];

  // 1. The shapes of every layer. Parts with the same name are joined (names ignore upper / lower case).
  const layers = new Map<string, { name: string; features: Feature[] }>();
  for (const part of input.parts) {
    let features: Feature[];
    if (part.folder === null) features = readKmlShapes(input.file, input.fileName);
    else if (Number.isInteger(part.folder) && folders[part.folder]) features = folders[part.folder].placemarks;
    else throw AppError.badRequest('Unknown folder in the file');
    const key = part.name.toLowerCase();
    const layer = layers.get(key) ?? { name: part.name, features: [] };
    layer.features.push(...features);
    layers.set(key, layer);
  }

  // 2. Check every layer before saving anything
  const planned: { name: string; sideId: number | null; country: string | null; features: Feature[] }[] = [];
  for (const layer of layers.values()) {
    const shapes = cleanShapes(layer.features);
    const label = layers.size > 1 ? `"${layer.name}": ` : '';
    if (shapes.features.length === 0) throw AppError.badRequest(`${label}There are no shapes to save`);
    // A file that is almost only pins is a list of sites (bases, air defence…), not a frontline.
    // Here every pin would become an explosion icon, so send the admin to the right import.
    if (shapes.icons >= 30 && shapes.areas + shapes.lines < shapes.icons / 10) {
      throw AppError.badRequest(
        `${label}This is a list of ${shapes.icons} places (pins), not frontlines. Import it in the Bases tab instead, so each place keeps its own icon.`,
      );
    }
    // A layer that already exists keeps its own side (or its country, without one): this adds a new version of it.
    // The side chosen in the form is for new layers.
    const owner = await layersRepository.findOwnerByName(layer.name);
    if (owner) {
      planned.push({ name: layer.name, sideId: owner.side_id, country: owner.side_id === null ? owner.country_code : null, features: layer.features });
    } else {
      planned.push({ name: layer.name, sideId: input.sideId, country: input.sideId === null ? input.country : null, features: layer.features });
    }
  }
  if (input.sideId !== null && !(await sidesRepository.findById(input.sideId))) throw AppError.badRequest('This side does not exist');
  if (planned.some((l) => l.sideId === null && !l.country)) throw AppError.badRequest('Choose the country of the layer');

  // 3. Save. Pins with their own picture in the KMZ keep it (icon "file"): pictures are saved in the same
  //    transaction, so a failed upload leaves none behind.
  const icons = fileIcons(input.file, input.fileName);
  const result: ImportLayerResult = { layers: [] };
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    for (const layer of planned) {
      const shapes = cleanShapes(icons.count > 0 ? await icons.markPins(client, layer.features) : layer.features);
      const geojson = { type: 'FeatureCollection' as const, features: shapes.features };
      const saved = await layersRepository.saveVersionWith(client, layer.name, layer.sideId, layer.country, input.snapshotDate, geojson, adminId, {
        note: input.note,
        source: 'upload',
      });
      result.layers.push({ name: layer.name, ...saved, areas: shapes.areas, lines: shapes.lines, icons: shapes.icons });
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK'); // nothing half-uploaded stays in the database
    throw err;
  } finally {
    client.release();
  }

  clearLayersCache(); // the public map must show the new versions
  return result;
}

// Shapes drawn in the map editor → one version of the layer
export async function saveLayer(input: SaveLayerInput, adminId: number): Promise<SaveLayerResult> {
  const shapes = cleanShapes(input.features);
  return saveVersion(input.name, input.sideId, input.country, input.snapshotDate, shapes, adminId, { note: input.note, source: 'drawn' });
}

// An old version becomes the current one again: its shapes are saved as a new version dated today
// (or replace today's version). The old one stays in the list, like every other version.
export async function restoreVersion(id: number, adminId: number): Promise<SaveLayerResult & { date: string }> {
  const old = await layersRepository.findVersion(id);
  if (!old) throw AppError.notFound('Layer version not found');
  const today = new Date().toISOString().slice(0, 10);
  if (old.snapshot_date === today) throw AppError.badRequest('This version is already the one dated today');
  const shapes = cleanShapes(old.geojson.features);
  const result = await saveVersion(old.name, old.side_id, old.side_id === null ? old.country_code : null, today, shapes, adminId, {
    note: `Put back the version of ${old.snapshot_date}`,
    source: 'restore',
  });
  return { ...result, date: today };
}

// One version with all its shapes, for the admin (compare, preview)
export async function getVersion(id: number) {
  const version = await layersRepository.findVersion(id);
  if (!version) throw AppError.notFound('Layer version not found');
  return version;
}

// "Still right": the Frontlines screen stops warning that this layer has not changed
export async function markChecked(name: string, adminId: number) {
  if (!(await layersRepository.nameExists(name))) throw AppError.notFound('Layer not found');
  await layersRepository.setChecked(name, adminId);
}

// Used by both: same name + same date → replace that version. Otherwise → new version.
// sideId null = a layer without a side: countryCode is then its country.
async function saveVersion(
  name: string,
  sideId: number | null,
  countryCode: string | null,
  snapshotDate: string,
  shapes: CleanShapes,
  adminId: number,
  meta: VersionMeta,
): Promise<SaveLayerResult> {
  if (shapes.features.length === 0) throw AppError.badRequest('There are no shapes to save');

  // 1. The side, if one was chosen, must exist
  if (sideId !== null) {
    const side = await sidesRepository.findById(sideId);
    if (!side) throw AppError.badRequest('This side does not exist');
  } else if (!countryCode) {
    throw AppError.badRequest('Choose the country of the layer');
  }

  // 2. A layer name always stays with the same side (or with no side, in the same country)
  const owner = await layersRepository.findOwnerByName(name);
  if (owner && owner.side_id !== sideId) {
    throw AppError.conflict(
      owner.side_id === null
        ? `"${name}" is a layer without a side. Save it without a side, or use a different layer name.`
        : `"${name}" already belongs to another side. Use a different layer name.`,
    );
  }
  if (owner && sideId === null && owner.country_code !== countryCode) {
    throw AppError.conflict(`"${name}" already belongs to another country. Use a different layer name.`);
  }

  // 3. Save: replace the version with the same name + date, or add a new one
  const geojson = { type: 'FeatureCollection' as const, features: shapes.features };

  let id = await layersRepository.findIdByNameAndDate(name, snapshotDate);
  const replaced = id !== null;
  if (id !== null) {
    await layersRepository.replaceShapes(id, geojson, adminId, meta);
  } else {
    id = await layersRepository.insert(name, sideId, countryCode, snapshotDate, geojson, adminId, meta);
  }

  clearLayersCache(); // the public map must show the new version
  return { id, replaced, areas: shapes.areas, lines: shapes.lines, icons: shapes.icons };
}

export async function deleteLayerVersion(id: number) {
  const deleted = await layersRepository.deleteById(id);
  if (deleted === 0) throw AppError.notFound('Layer version not found');
  clearLayersCache(); // an older version (or nothing) shows now
}

// Admin: hide a layer from the public map, or show it again (all its versions, by name)
export async function setLayerHidden(name: string, hidden: boolean) {
  if (!(await layersRepository.nameExists(name))) throw AppError.notFound('Layer not found');
  await layersRepository.setHidden(name, hidden);
  clearLayersCache(); // the layer appears on / disappears from the public map
}
// ---------- The timeline (‹ date ›) ----------

// "2025-03-12" → the same text if it is a real date, else null. A date after today becomes today (no future map).
export function readTimelineDate(text: unknown): string | null {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const day = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== text) return null; // e.g. 2025-02-30
  const today = new Date().toISOString().slice(0, 10);
  return text > today ? today : text;
}

// The dates the ‹ › arrows jump between
export async function getTimelineDates() {
  return layersRepository.findTimelineDates();
}

// Which version of each layer was showing on this date (no shapes)
export async function getVersionsAt(dateText: unknown) {
  const date = readTimelineDate(dateText);
  if (!date) throw AppError.badRequest('date must be a real date like 2025-03-12');
  return layersRepository.findVersionsAt(date);
}

// One version with its (lighter) shapes, in the same shape as the public map's layers, so the map draws it as usual.
// A hidden layer answers "not found", like a missing one: nobody can see it by trying ids.
export async function getPublicVersion(id: number) {
  const version = await layersRepository.findPublicVersion(id);
  if (!version) throw AppError.notFound('Layer version not found');
  const shapes = await layersRepository.findSimplifiedShapes(id);
  return {
    ...version,
    hidden: false,
    geojson: {
      type: 'FeatureCollection',
      features: shapes.map((shape) => ({ type: 'Feature', properties: shape.properties, geometry: shape.geometry })),
    },
  };
}
