// ads: reads req, calls service, sends res.
import type { NextFunction, Request, Response } from 'express';
import * as adsService from '../services/ads.service';
import {
  AD_DEVICES,
  AD_FORMATS,
  AD_PLACEMENTS,
  PLACEMENTS_FOR,
  type AdDevice,
  type AdFormat,
  type AdPlacement,
  type AdUnitInput,
} from '../types/ads.types';
import { AppError } from '../utils/AppError';

// GET /api/ads — the units that are on (public). Browsers may keep it a minute.
export async function getAds(_req: Request, res: Response, next: NextFunction) {
  try {
    res.set('Cache-Control', 'public, max-age=60');
    res.json(await adsService.getPublicAds());
  } catch (err) {
    next(err);
  }
}

// GET /api/ads/admin — every unit, off ones too
export async function getAdminAds(_req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await adsService.getAllAds());
  } catch (err) {
    next(err);
  }
}

// POST /api/ads  { name, format, placement, code, width, height, device, enabled, sort }
export async function createAd(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await adsService.createAd(readAd(req.body)));
  } catch (err) {
    next(err);
  }
}

// PUT /api/ads/:id — same body as POST
export async function updateAd(req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await adsService.updateAd(readId(req.params.id), readAd(req.body)));
  } catch (err) {
    next(err);
  }
}

// PATCH /api/ads/:id/enabled  { enabled: true | false }
export async function setAdEnabled(req: Request, res: Response, next: NextFunction) {
  try {
    const id = readId(req.params.id);
    if (typeof req.body?.enabled !== 'boolean') throw AppError.badRequest('enabled must be true or false');
    await adsService.setAdEnabled(id, req.body.enabled);
    res.json({ id, enabled: req.body.enabled });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/ads/:id
export async function deleteAd(req: Request, res: Response, next: NextFunction) {
  try {
    await adsService.deleteAd(readId(req.params.id));
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

// ---------- Checking what was sent ----------

function readId(value: string): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw AppError.badRequest('Invalid id');
  return id;
}

function readSize(value: unknown, field: string): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 2000) throw AppError.badRequest(`${field} must be a number of pixels (1 to 2000)`);
  return n;
}

function readAd(body: any): AdUnitInput {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!name) throw AppError.badRequest('Write a name');
  if (name.length > 100) throw AppError.badRequest('The name is too long (max 100 characters)');

  const format = body?.format as AdFormat;
  if (!AD_FORMATS.includes(format)) throw AppError.badRequest(`format must be one of: ${AD_FORMATS.join(', ')}`);

  const placement = body?.placement as AdPlacement;
  if (!AD_PLACEMENTS.includes(placement)) throw AppError.badRequest('Choose where the ad shows');
  if (!PLACEMENTS_FOR[format].includes(placement)) {
    throw AppError.badRequest(`A ${format.replace('_', ' ')} can only go in: ${PLACEMENTS_FOR[format].join(', ')}`);
  }

  const device = (body?.device ?? 'all') as AdDevice;
  if (!AD_DEVICES.includes(device)) throw AppError.badRequest(`device must be one of: ${AD_DEVICES.join(', ')}`);

  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  if (!code) throw AppError.badRequest(format === 'smartlink' ? 'Paste the smartlink address' : 'Paste the ad code');
  if (code.length > 20_000) throw AppError.badRequest('The ad code is too long');
  if (format === 'smartlink') {
    // A smartlink is only an address: visitors click it, so it must be a real web link
    let url: URL;
    try {
      url = new URL(code);
    } catch {
      throw AppError.badRequest('The smartlink must be a web address starting with https://');
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw AppError.badRequest('The smartlink must be a web address starting with https://');
  } else if (!/<script[\s>]/i.test(code)) {
    throw AppError.badRequest('This does not look like ad code: it should contain a <script> tag (copy it from "GET CODE")');
  }

  let width = readSize(body?.width, 'Width');
  let height = readSize(body?.height, 'Height');
  if (format === 'banner') {
    if (width === null || height === null) throw AppError.badRequest('A banner needs its width and height (e.g. 300 x 250)');
  } else {
    width = null;
    height = null;
  }

  const sort = Number(body?.sort ?? 0);
  if (!Number.isInteger(sort) || Math.abs(sort) > 1000) throw AppError.badRequest('Order must be a whole number');

  return { name, format, placement, code, width, height, device, enabled: body?.enabled !== false, sort };
}
