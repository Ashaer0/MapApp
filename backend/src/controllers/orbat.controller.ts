import type { NextFunction, Request, Response } from 'express';
import * as orbatService from '../services/orbat.service';
import { AFFILIATIONS, ECHELONS, UNIT_TYPES, type Affiliation, type Echelon, type OrbatUnitInput, type UnitType } from '../types/orbat.types';
import { AppError } from '../utils/AppError';

// GET /api/orbat            — every unit (public)
// GET /api/orbat?country=YE — one country's units
export async function getUnits(req: Request, res: Response, next: NextFunction) {
  try {
    const country = typeof req.query.country === 'string' ? req.query.country.trim().toUpperCase() : '';
    if (country && !/^[A-Z]{2}$/.test(country)) throw AppError.badRequest('Invalid country');
    res.json(await orbatService.getUnits(country || undefined));
  } catch (err) {
    next(err);
  }
}

// POST /api/orbat
export async function createUnit(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await orbatService.createUnit(readUnit(req.body), res.locals.adminId));
  } catch (err) {
    next(err);
  }
}

// PUT /api/orbat/12 — same body as POST
export async function updateUnit(req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await orbatService.updateUnit(readId(req.params.id), readUnit(req.body)));
  } catch (err) {
    next(err);
  }
}

// PATCH /api/orbat/12/position — { lng, lat } to move it, { lng: null, lat: null } to take it off the map
export async function setPosition(req: Request, res: Response, next: NextFunction) {
  try {
    const { lng, lat } = readPosition(req.body?.lng, req.body?.lat);
    res.json(await orbatService.setPosition(readId(req.params.id), lng, lat));
  } catch (err) {
    next(err);
  }
}

// DELETE /api/orbat/12 — its sub-units move up to the top of the tree
export async function deleteUnit(req: Request, res: Response, next: NextFunction) {
  try {
    await orbatService.deleteUnit(readId(req.params.id));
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
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw AppError.badRequest(`Invalid ${what}`);
  return id;
}

function readText(value: unknown, field: string, max: number, required = false): string | null {
  const text = typeof value === 'string' ? value.trim() : '';
  if (required && !text) throw AppError.badRequest(`${field} is required`);
  if (text.length > max) throw AppError.badRequest(`${field} is too long (max ${max} characters)`);
  return text || null;
}

function oneOf<T extends string>(value: unknown, list: readonly T[], field: string): T {
  if (!list.includes(value as T)) throw AppError.badRequest(`${field} must be one of ${list.join(', ')}`);
  return value as T;
}

// Both empty (not on the map) or both numbers in range
function readPosition(lngValue: unknown, latValue: unknown): { lng: number | null; lat: number | null } {
  const empty = (v: unknown) => v === undefined || v === null || v === '';
  if (empty(lngValue) && empty(latValue)) return { lng: null, lat: null };
  const lng = Number(lngValue);
  const lat = Number(latValue);
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) throw AppError.badRequest('Longitude must be from -180 to 180');
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw AppError.badRequest('Latitude must be from -90 to 90');
  return { lng, lat };
}

// Body: { side_id, parent_id, name, short_name, unit_type, echelon, affiliation, headquarters, lng, lat,
//         commander, strength, equipment, description, source, sort_order }
function readUnit(body: any): OrbatUnitInput {
  const sideId = readOptionalId(body?.side_id, 'side');
  if (sideId === null) throw AppError.badRequest('Choose a side');
  const sortOrder = body?.sort_order === undefined || body?.sort_order === '' ? 0 : Number(body.sort_order);
  if (!Number.isInteger(sortOrder) || Math.abs(sortOrder) > 10000) throw AppError.badRequest('Order must be a whole number');
  const { lng, lat } = readPosition(body?.lng, body?.lat);
  return {
    sideId,
    parentId: readOptionalId(body?.parent_id, 'parent unit'),
    name: readText(body?.name, 'Name', 150, true)!,
    shortName: readText(body?.short_name, 'Short name', 40),
    unitType: oneOf<UnitType>(body?.unit_type, UNIT_TYPES, 'Type'),
    echelon: oneOf<Echelon>(body?.echelon ?? 'none', ECHELONS, 'Size'),
    affiliation: oneOf<Affiliation>(body?.affiliation ?? 'hostile', AFFILIATIONS, 'Frame'),
    headquarters: body?.headquarters === true,
    lng,
    lat,
    commander: readText(body?.commander, 'Commander', 150),
    strength: readText(body?.strength, 'Strength', 100),
    equipment: readText(body?.equipment, 'Equipment', 500),
    description: readText(body?.description, 'Description', 5000),
    source: readText(body?.source, 'Source', 500),
    sortOrder,
  };
}
