import type { NextFunction, Request, Response } from 'express';
import * as service from '../services/emailSettings.service';
import type { EmailSettingsInput } from '../types/emailSettings.types';
import { AppError } from '../utils/AppError';

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;

// Reads and checks the form. Throws 400 with the field's problem.
function readInput(body: any): EmailSettingsInput {
  const host = str(body?.host, 253);
  if (!/^[a-z0-9.-]+$/i.test(host)) throw AppError.badRequest('Write the SMTP server, e.g. smtp.hostinger.com');
  const port = Number(body?.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw AppError.badRequest('The port is a number, usually 465 or 587');
  const user = str(body?.user, 254);
  const pass = body?.pass === null ? null : typeof body?.pass === 'string' ? body.pass.slice(0, 500) : undefined;
  const from_name = str(body?.from_name, 80).replace(/[<>"]/g, '');
  const from_email = str(body?.from_email, 254).toLowerCase();
  if (from_email && !EMAIL.test(from_email)) throw AppError.badRequest('The "From" email is not a valid address');
  if (!from_email && !EMAIL.test(user)) throw AppError.badRequest('Write the "From" email (the address the emails come from)');
  const site_url = str(body?.site_url, 200).replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s/]+/i.test(site_url)) throw AppError.badRequest('The site address starts with https://, e.g. https://w3map.net');
  return { host, port, user, pass, from_name, from_email, site_url };
}

// GET /api/settings/email
export async function getEmailSettings(_req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await service.getEmailSettings());
  } catch (err) {
    next(err);
  }
}

// PUT /api/settings/email
export async function saveEmailSettings(req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await service.saveEmailSettings(readInput(req.body), res.locals.adminId));
  } catch (err) {
    next(err);
  }
}

// DELETE /api/settings/email — back to the server variables
export async function removeEmailSettings(_req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await service.removeEmailSettings());
  } catch (err) {
    next(err);
  }
}

// POST /api/settings/email/test  { ...the form, to: "me@example.com" }
export async function sendTestEmail(req: Request, res: Response, next: NextFunction) {
  try {
    const to = str(req.body?.to, 254).toLowerCase();
    if (!EMAIL.test(to)) throw AppError.badRequest('Write the address to send the test to');
    await service.sendTestEmail(readInput(req.body), to);
    res.json({ sent: true });
  } catch (err) {
    next(err);
  }
}
