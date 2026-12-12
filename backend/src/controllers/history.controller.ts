import type { NextFunction, Request, Response } from 'express';
import * as historyService from '../services/history.service';
import { MOVER_KINDS, type HistoryInput, type HistoryMoverInput, type HistoryStepInput, type MoverKind } from '../types/history.types';
import { AppError } from '../utils/AppError';

// ---------- Visitors ----------

// GET /api/history — published stories (for the gold labels on the map)
export async function getPublishedStories(_req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await historyService.getPublishedStories());
  } catch (err) {
    next(err);
  }
}

// GET /api/history/12 — one published story with its steps, movers and weapons
export async function getPublishedStory(req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await historyService.getPublishedStory(readId(req.params.id)));
  } catch (err) {
    next(err);
  }
}

// ---------- Admin ----------

// GET /api/history/admin — every story, drafts too
export async function getAllStories(_req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await historyService.getAllStories());
  } catch (err) {
    next(err);
  }
}

// GET /api/history/admin/12 — one whole story, even a draft (for the edit form)
export async function getStoryForAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await historyService.getStory(readId(req.params.id)));
  } catch (err) {
    next(err);
  }
}

// POST /api/history — the whole story at once (see readStory for the fields)
export async function createStory(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await historyService.createStory(readStory(req.body), res.locals.adminId));
  } catch (err) {
    next(err);
  }
}

// PUT /api/history/12 — same body as POST; the steps, movers and weapons sent replace the old ones
export async function updateStory(req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await historyService.updateStory(readId(req.params.id), readStory(req.body)));
  } catch (err) {
    next(err);
  }
}

// DELETE /api/history/12 — its steps, movers and weapons go with it
export async function deleteStory(req: Request, res: Response, next: NextFunction) {
  try {
    await historyService.deleteStory(readId(req.params.id));
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

// ---------- Checking what was sent ----------

function readId(value: unknown): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw AppError.badRequest('Invalid id');
  return id;
}

function readOptionalId(value: unknown, what: string): number | null {
  if (value === undefined || value === null || value === '') return null;
  if (!Number.isInteger(value) || (value as number) < 1) throw AppError.badRequest(`Invalid ${what}`);
  return value as number;
}

function readText(value: unknown, field: string, maxLength: number, required: boolean): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (required && text === '') throw AppError.badRequest(`${field} is required`);
  if (text.length > maxLength) throw AppError.badRequest(`${field} is too long (max ${maxLength} characters)`);
  return text;
}

// "2026-01-03T09:00" (what <input type="datetime-local"> sends; seconds are dropped)
function readTime(value: unknown, field: string): string {
  const text = typeof value === 'string' ? value.slice(0, 16) : '';
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text) || Number.isNaN(Date.parse(text))) {
    throw AppError.badRequest(`${field}: choose a date and time`);
  }
  return text;
}

function readNumber(value: unknown, field: string, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number.NaN;
  if (!Number.isFinite(n) || n < min || n > max) throw AppError.badRequest(`${field} must be a number from ${min} to ${max}`);
  return n;
}

const readLng = (v: unknown, field: string) => readNumber(v, `${field} longitude`, -180, 180);
const readLat = (v: unknown, field: string) => readNumber(v, `${field} latitude`, -90, 90);

function readList(value: unknown, field: string, max: number): any[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw AppError.badRequest(`${field} must be a list`);
  if (value.length > max) throw AppError.badRequest(`Too many ${field} (max ${max})`);
  return value;
}

function readStep(s: any, i: number): HistoryStepInput {
  const name = `Step ${i + 1}`;
  const camera = s?.camera ?? null;
  return {
    happensAt: readTime(s?.happens_at, `${name} time`),
    title: readText(s?.title, `${name} title`, 200, true),
    body: readText(s?.body, `${name} text`, 2000, false),
    imageId: readOptionalId(s?.image_id, `${name} picture`),
    source: readText(s?.source, `${name} source`, 500, false),
    camera: camera === null
      ? null
      : { lng: readLng(camera.lng, `${name} camera`), lat: readLat(camera.lat, `${name} camera`), zoom: readNumber(camera.zoom, `${name} camera zoom`, 1, 18) },
  };
}

function readMover(m: any, i: number): HistoryMoverInput {
  const name = `Mover ${i + 1}`;
  if (!MOVER_KINDS.includes(m?.kind)) throw AppError.badRequest(`${name}: the type must be one of ${MOVER_KINDS.join(', ')}`);
  return {
    kind: m.kind as MoverKind,
    label: readText(m?.label, `${name} label`, 120, false),
    fromLng: readLng(m?.from_lng, `${name} start`),
    fromLat: readLat(m?.from_lat, `${name} start`),
    toLng: readLng(m?.to_lng, `${name} end`),
    toLat: readLat(m?.to_lat, `${name} end`),
    departsAt: readTime(m?.departs_at, `${name} leaves`),
    arrivesAt: readTime(m?.arrives_at, `${name} arrives`),
    approximate: m?.approximate !== false, // approximate unless the admin says it's exact
    weaponId: readOptionalId(m?.weapon_id, `${name} weapon`),
  };
}

// Body: { title, summary, why (HTML), language, country, label_lng, label_lat, starts_at, ends_at, time_label,
//         sources, cover_image_id, status, steps: [...], movers: [...], weapons: [{ weapon_id, note }] }
function readStory(body: any): HistoryInput {
  if (body?.status !== 'draft' && body?.status !== 'published') throw AppError.badRequest('status must be "draft" or "published"');
  if (body?.language !== 'en' && body?.language !== 'ar') throw AppError.badRequest('language must be "en" or "ar"');
  const country = typeof body?.country === 'string' ? body.country.trim().toUpperCase() : '';
  if (!/^[A-Z]{2}$/.test(country)) throw AppError.badRequest('Choose the country');
  if (typeof body?.why === 'string' && body.why.length > 500_000) throw AppError.badRequest('"Why it happened" is too long');

  return {
    title: readText(body?.title, 'Title', 200, true),
    summary: readText(body?.summary, 'Summary', 400, false),
    why: typeof body?.why === 'string' ? body.why : '',
    language: body.language,
    countryCode: country,
    labelLng: readLng(body?.label_lng, 'Map label'),
    labelLat: readLat(body?.label_lat, 'Map label'),
    startsAt: readTime(body?.starts_at, 'Timeline start'),
    endsAt: readTime(body?.ends_at, 'Timeline end'),
    timeLabel: readText(body?.time_label, 'Clock name', 60, false),
    sources: readText(body?.sources, 'Sources', 5000, false),
    coverImageId: readOptionalId(body?.cover_image_id, 'cover picture'),
    status: body.status,
    steps: readList(body?.steps, 'steps', 100).map(readStep),
    movers: readList(body?.movers, 'movers', 200).map(readMover),
    weapons: readList(body?.weapons, 'weapons', 50).map((w: any) => ({
      weaponId: readId(w?.weapon_id),
      note: readText(w?.note, 'Weapon note', 300, false),
    })),
  };
}