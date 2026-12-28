import type { Request, Response, NextFunction } from 'express';
import * as layersService from '../services/layers.service';
import type { ImportLayerPart } from '../types/layers.types';
import { AppError } from '../utils/AppError';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// GET /api/layers — the newest version of every layer (public map), from the memory cache.
// "no-cache" = the browser keeps a copy but asks first; it sends back the ETag, and if nothing changed
// Express answers 304 "not modified" with no data, so a returning visitor downloads almost nothing.
export async function getLayers(_req: Request, res: Response, next: NextFunction) {
  try {
    const { json, etag } = await layersService.getLatestLayersCached();
    res.set({ 'Cache-Control': 'no-cache', ETag: etag });
    res.type('json').send(json); // Express itself compares the ETag and sends 304 when it matches
  } catch (err) {
    next(err);
  }
}

// ---------- The timeline (‹ date ›) ----------
// - the dates, and "which versions on a date", change whenever an admin saves a layer, so the browser asks again
//   every time ("no-cache"). They are tiny, and when nothing changed Express answers 304 "not modified" (ETag) with no data.
// - a version's shapes at /version/12?v=STAMP never change (STAMP changes with them): kept a year, "immutable"
//   = the browser doesn't even ask again. Going back to a date already seen costs no download and no database.
const ASK_AGAIN = 'no-cache';
const ONE_YEAR = 'public, max-age=31536000, immutable';

// GET /api/layers/dates → [{ date, country_code }] — the dates on which a layer changed
export async function getTimelineDates(_req: Request, res: Response, next: NextFunction) {
  try {
    res.set('Cache-Control', ASK_AGAIN).json(await layersService.getTimelineDates());
  } catch (err) {
    next(err);
  }
}

// GET /api/layers/at?date=2025-03-12 → the version of each layer showing on that date (no shapes)
export async function getVersionsAt(req: Request, res: Response, next: NextFunction) {
  try {
    res.set('Cache-Control', ASK_AGAIN).json(await layersService.getVersionsAt(req.query.date));
  } catch (err) {
    next(err);
  }
}

// GET /api/layers/version/12?v=1734… → one version with its shapes
// Only the right ?v= gets the year-long cache: an old or missing one gets no cache, so it is never kept by mistake.
export async function getPublicVersion(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) throw AppError.badRequest('id must be a positive whole number');
    const version = await layersService.getPublicVersion(id);
    res.set('Cache-Control', req.query.v === String(version.stamp) ? ONE_YEAR : 'no-cache').json(version);
  } catch (err) {
    next(err);
  }
}

// GET /api/layers/admin — the newest version of every layer, hidden ones too (admin only: the map editor)
export async function getAllLayers(_req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await layersService.getAllLatestLayers());
  } catch (err) {
    next(err);
  }
}

// GET /api/layers/versions — every saved version (admin only)
export async function getLayerVersions(_req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await layersService.getLayerVersions());
  } catch (err) {
    next(err);
  }
}

// POST /api/layers  (admin only, JSON) — shapes drawn in the map editor
// Body: { name: "Taiz front", side_id: 1, date: "2026-10-29", features: [...] }  (no side_id → country: "YE")
export async function saveLayer(req: Request, res: Response, next: NextFunction) {
  try {
    const { name, sideId, country, date } = readLayerFields(req.body);
    const features = req.body?.features;
    if (!Array.isArray(features)) throw AppError.badRequest('features must be a list of shapes');

    const result = await layersService.saveLayer(
      { name, sideId, country, snapshotDate: date, features, note: readNote(req.body) },
      res.locals.adminId,
    );
    res.status(result.replaced ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
}

// The uploaded .kml / .kmz file (added by multer). Throws 400 if missing or of another type.
function readUploadedFile(req: Request): { buffer: Buffer; fileName: string } {
  const file = req.file;
  if (!file) throw AppError.badRequest('Choose a .kml or .kmz file');
  const fileName = file.originalname.toLowerCase();
  if (!fileName.endsWith('.kml') && !fileName.endsWith('.kmz')) {
    throw AppError.badRequest('Only .kml and .kmz files are allowed');
  }
  return { buffer: file.buffer, fileName };
}

// POST /api/layers/import/folders  (admin only, multipart form: file) — the file's folders, nothing saved
// → [{ index: 0, name: "Taiz / North", areas: 3, lines: 1, icons: 0 }, …]  (name null = outside every folder)
export async function readUploadFolders(req: Request, res: Response, next: NextFunction) {
  try {
    const { buffer, fileName } = readUploadedFile(req);
    res.json(layersService.readUploadFolders(buffer, fileName));
  } catch (err) {
    next(err);
  }
}

// POST /api/layers/import  (admin only, multipart form)
// Fields: file (.kml/.kmz), side_id (e.g. 1, optional: without it, country "YE"), date ("YYYY-MM-DD"), and either
//   name ("Taiz front"): the whole file as one layer, or
//   layers: JSON [{ "folder": 0, "name": "Taiz front" }, …]: one layer per folder (the folders' index from /import/folders)
// The side is for new layers: a layer name that already exists keeps its own side.
export async function importLayer(req: Request, res: Response, next: NextFunction) {
  try {
    const { buffer, fileName } = readUploadedFile(req);
    const parts = readParts(req.body);
    const { sideId, country, date } = readSideAndDate(req.body);
    const result = await layersService.importLayer(
      { file: buffer, fileName, parts, sideId, country, snapshotDate: date, note: readNote(req.body) },
      res.locals.adminId,
    );
    res.status(result.layers.every((l) => l.replaced) ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
}

// The layers of an upload: "layers" (one per folder, as JSON text: a form only sends text), else "name" (the whole file)
function readParts(body: any): ImportLayerPart[] {
  if (body?.layers === undefined) return [{ folder: null, name: readLayerName(body?.name) }];
  let list: unknown;
  try {
    list = JSON.parse(String(body.layers));
  } catch {
    throw AppError.badRequest('layers must be a list');
  }
  if (!Array.isArray(list) || list.length === 0) throw AppError.badRequest('Choose at least one folder');
  if (list.length > 200) throw AppError.badRequest('Too many layers (max 200)');
  return list.map((item: any) => {
    const folder = item?.folder === null ? null : Number(item?.folder);
    if (folder !== null && (!Number.isInteger(folder) || folder < 0)) throw AppError.badRequest('Unknown folder in the file');
    return { folder, name: readLayerName(item?.name) };
  });
}

// DELETE /api/layers/:id  (admin only) — deletes one version
export async function deleteLayerVersion(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) throw AppError.badRequest('Invalid layer id');
    await layersService.deleteLayerVersion(id);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

// PATCH /api/layers/visibility  (admin only)
// Body: { name: "Taiz front", hidden: true } — hides that layer from the public map (false = show it again)
export async function setLayerHidden(req: Request, res: Response, next: NextFunction) {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) throw AppError.badRequest('Layer name is required');
    if (typeof req.body?.hidden !== 'boolean') throw AppError.badRequest('hidden must be true or false');
    await layersService.setLayerHidden(name, req.body.hidden);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

// GET /api/layers/versions/:id  (editors) — one version with all its shapes
export async function getLayerVersion(req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await layersService.getVersion(readId(req.params.id)));
  } catch (err) {
    next(err);
  }
}

// POST /api/layers/versions/:id/restore  (editors) — this old version becomes the current one (dated today)
export async function restoreLayerVersion(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await layersService.restoreVersion(readId(req.params.id), res.locals.adminId));
  } catch (err) {
    next(err);
  }
}

// POST /api/layers/checked  (editors) — Body: { name: "Taiz front" }: this layer is still right
export async function markLayerChecked(req: Request, res: Response, next: NextFunction) {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) throw AppError.badRequest('Layer name is required');
    await layersService.markChecked(name, res.locals.adminId);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

function readId(text: unknown): number {
  const id = Number(text);
  if (!Number.isInteger(id) || id < 1) throw AppError.badRequest('Invalid layer id');
  return id;
}

// The optional note saved with a version ("what changed"): at most 500 characters, '' = none
function readNote(body: any): string | null {
  if (body?.note === undefined || body?.note === null) return null;
  if (typeof body.note !== 'string') throw AppError.badRequest('note must be text');
  const note = body.note.trim();
  if (note.length > 500) throw AppError.badRequest('The note is too long (max 500 characters)');
  return note || null;
}

// Layer name, side and date are needed for both upload and save. Throws 400 if they are wrong.
// The side is optional: without one, the layer needs its country (country: "YE").
function readLayerFields(body: any): { name: string; sideId: number | null; country: string | null; date: string } {
  return { name: readLayerName(body?.name), ...readSideAndDate(body) };
}

function readLayerName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (name.length < 1 || name.length > 150) {
    throw AppError.badRequest('Layer name is required (max 150 characters)');
  }
  return name;
}

function readSideAndDate(body: any): { sideId: number | null; country: string | null; date: string } {
  // Number(): a form upload sends "1" as text, the editor sends 1 as a number
  const rawSide = body?.side_id;
  const noSide = rawSide === undefined || rawSide === null || rawSide === '' || rawSide === 'null';
  const sideId = noSide ? null : Number(rawSide);
  if (sideId !== null && (!Number.isInteger(sideId) || sideId < 1)) {
    throw AppError.badRequest('This side does not exist');
  }
  const country = typeof body?.country === 'string' ? body.country.trim().toUpperCase() : '';
  if (sideId === null && !/^[A-Z]{2}$/.test(country)) {
    throw AppError.badRequest('Choose the country of the layer');
  }

  const date = typeof body?.date === 'string' ? body.date : '';
  const parsedDate = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsedDate.getTime())) {
    throw AppError.badRequest('date must look like 2026-10-24');
  }
  if (parsedDate.getTime() > Date.now() + ONE_DAY_MS) {
    throw AppError.badRequest('date cannot be in the future');
  }

  return { sideId, country: sideId === null ? country : null, date };
}
