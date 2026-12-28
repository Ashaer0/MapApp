import type { NextFunction, Request, Response } from 'express';
import * as auth from '../services/community.auth.service';
import * as maps from '../services/community.maps.service';
import * as repo from '../repositories/community.repository';
import { BASEMAPS, SITE_LAYERS, VISIBILITIES, type Basemap, type MapInput, type SiteLayer, type Visibility } from '../types/community.types';
import { AppError } from '../utils/AppError';
import { readSocials } from '../utils/socials';
import * as oauth from '../services/community.oauth.service';
import { siteUrl } from '../utils/mailer';
import { PROVIDERS, type Provider } from '../types/community.types';
import { rateLimit } from '../utils/rateLimit';

type Handler = (req: Request, res: Response) => Promise<unknown>;
// Runs a handler and sends errors to the error handler
const wrap = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

const MINUTE = 60_000;
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

function readEmail(v: unknown): string {
  const email = str(v).toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw AppError.badRequest('Write a valid email address');
  return email;
}

function readId(v: unknown): number {
  const id = Number(v);
  if (!Number.isInteger(id) || id < 1) throw AppError.badRequest('Invalid id');
  return id;
}

// ---------- Accounts ----------

// POST /api/community/auth/register  { email, username, password }
export const register = wrap(async (req, res) => {
  rateLimit(`register|${req.ip}`, 5, 60 * MINUTE, 'Too many new accounts from your connection. Try again later.');
  const username = str(req.body?.username);
  if (!/^[A-Za-z0-9_]{3,30}$/.test(username)) throw AppError.badRequest('Username: 3 to 30 letters, numbers or _ (no spaces)');
  await auth.register(readEmail(req.body?.email), username, typeof req.body?.password === 'string' ? req.body.password : '');
  res.status(201).json({ ok: true });
});

// POST /api/community/auth/verify  { token }
export const verify = wrap(async (req, res) => {
  res.json(await auth.verifyEmail(str(req.body?.token)));
});

// POST /api/community/auth/resend  { email }
export const resend = wrap(async (req, res) => {
  rateLimit(`mail|${req.ip}`, 10, 60 * MINUTE);
  await auth.resendVerification(readEmail(req.body?.email));
  res.json({ ok: true });
});

// POST /api/community/auth/login  { login, password }  (login = email or username)
export const login = wrap(async (req, res) => {
  const name = str(req.body?.login);
  rateLimit(`login|${req.ip}|${name.toLowerCase()}`, 10, 15 * MINUTE, 'Too many wrong passwords. Try again in 15 minutes.');
  if (!name || typeof req.body?.password !== 'string') throw AppError.badRequest('Write your email (or username) and password');
  res.json(await auth.login(name, req.body.password));
});

// POST /api/community/auth/forgot  { email } — always "ok", so nobody learns who has an account
export const forgot = wrap(async (req, res) => {
  rateLimit(`mail|${req.ip}`, 10, 60 * MINUTE);
  await auth.forgotPassword(readEmail(req.body?.email));
  res.json({ ok: true });
});

// POST /api/community/auth/reset  { token, password }
export const reset = wrap(async (req, res) => {
  rateLimit(`reset|${req.ip}`, 20, 60 * MINUTE);
  res.json(await auth.resetPassword(str(req.body?.token), typeof req.body?.password === 'string' ? req.body.password : ''));
});

// GET /api/community/me
export const me = wrap(async (_req, res) => {
  res.json(await repo.findMe(res.locals.mapperId));
});

// PUT /api/community/me  { display_name, bio, socials: { x, instagram, telegram, youtube, facebook, tiktok, website } }
export const updateMe = wrap(async (req, res) => {
  const name = str(req.body?.display_name);
  const bio = str(req.body?.bio);
  if (name.length > 80) throw AppError.badRequest('Name is too long (max 80 characters)');
  if (bio.length > 500) throw AppError.badRequest('About you is too long (max 500 characters)');
  await repo.updateProfile(res.locals.mapperId, name || null, bio || null, readSocials(req.body?.socials));
  res.json(await repo.findMe(res.locals.mapperId));
});

// POST /api/community/me/password  { current, password }
export const changePassword = wrap(async (req, res) => {
  res.json(await auth.changePassword(res.locals.mapperId, str(req.body?.current), typeof req.body?.password === 'string' ? req.body.password : ''));
});

// ---------- Google / X ----------

const OAUTH_COOKIE = 'cm_oauth';
const apiUrl = (req: Request) => (process.env.API_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');

function readProvider(req: Request): Provider {
  const p = req.params.provider;
  if (!(PROVIDERS as readonly string[]).includes(p)) throw AppError.notFound('Unknown login');
  return p as Provider;
}

function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

function oauthCookie(req: Request, value: string, maxAge: number) {
  const secure = apiUrl(req).startsWith('https://') ? '; Secure' : '';
  return `${OAUTH_COOKIE}=${encodeURIComponent(value)}; Path=/api/community/auth/oauth; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

// Back to the site. The login is after "#", so it is never sent to a server or kept in its logs.
function backToSite(res: Response, params: Record<string, string>) {
  res.redirect(302, `${siteUrl()}/community/oauth#${new URLSearchParams(params)}`);
}

// GET /api/community/auth/providers → ["google", "x"]: the buttons to show
export const providers = wrap(async (_req, res) => {
  res.json(oauth.enabledProviders());
});

// GET /api/community/auth/oauth/:provider/start[?ticket=…]  (a page change, not a fetch)
export const oauthStart = async (req: Request, res: Response) => {
  try {
    rateLimit(`oauth|${req.ip}`, 30, 15 * MINUTE);
    const started = await oauth.start(readProvider(req), apiUrl(req), str(req.query.ticket) || null);
    res.setHeader('Set-Cookie', oauthCookie(req, started.cookie, 600));
    res.redirect(302, started.url);
  } catch (err) {
    backToSite(res, { error: err instanceof AppError ? err.message : 'Could not start logging in' });
  }
};

// GET /api/community/auth/oauth/:provider/callback?code=…&state=…  (Google / X send the browser here)
export const oauthCallback = async (req: Request, res: Response) => {
  res.setHeader('Set-Cookie', oauthCookie(req, '', 0));
  try {
    if (req.query.error) return backToSite(res, { error: 'You did not allow it. Nothing was changed.' });
    const provider = readProvider(req);
    const done = await oauth.finish(provider, apiUrl(req), str(req.query.code), str(req.query.state), readCookie(req, OAUTH_COOKIE));
    if (done.linked) return backToSite(res, { linked: done.linked });
    backToSite(res, { token: done.token!, username: done.username!, ...(done.isNew && { new: '1' }) });
  } catch (err) {
    if (!(err instanceof AppError)) console.error('[oauth]', err);
    backToSite(res, { error: err instanceof AppError ? err.message : 'Could not finish logging in. Try again.' });
  }
};

// POST /api/community/me/link/:provider → { url }: the page to go to, to link Google / X to this account
export const linkStart = wrap(async (req, res) => {
  const provider = readProvider(req);
  if (!oauth.enabledProviders().includes(provider)) throw AppError.notFound('This login is not set up');
  const user = await repo.findAuthById(res.locals.mapperId);
  if (!user) throw AppError.unauthorized('Please log in again');
  const ticket = oauth.makeLinkTicket(user.id, user.token_version);
  res.json({ url: `${apiUrl(req)}/api/community/auth/oauth/${provider}/start?ticket=${encodeURIComponent(ticket)}` });
});

// DELETE /api/community/me/identities/:provider
export const unlink = wrap(async (req, res) => {
  await oauth.unlink(res.locals.mapperId, readProvider(req));
  res.json(await repo.findMe(res.locals.mapperId));
});

// ---------- My maps ----------

function readMap(body: any): MapInput {
  const title = str(body?.title);
  if (!title) throw AppError.badRequest('Give the map a title');
  if (title.length > 120) throw AppError.badRequest('The title is too long (max 120 characters)');
  const description = str(body?.description);
  if (description.length > 5000) throw AppError.badRequest('The description is too long (max 5000 characters)');
  const features = Array.isArray(body?.features) ? body.features : [];
  const num = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
  const visibility = VISIBILITIES.includes(body?.visibility) ? (body.visibility as Visibility) : 'draft';
  const basemap = BASEMAPS.includes(body?.basemap) ? (body.basemap as Basemap) : 'satellite';
  // Data added from the live map in the editor: which countries and layers (credited on the map)
  const site = body?.site_data;
  const countries = Array.isArray(site?.countries) ? site.countries.filter((c: unknown) => typeof c === 'string' && /^([A-Z]{2}|ALL)$/.test(c)).slice(0, 50) : [];
  const layers = Array.isArray(site?.layers) ? site.layers.filter((l: unknown) => SITE_LAYERS.includes(l as SiteLayer)) : [];
  return {
    title,
    description: description || null,
    features,
    centerLng: num(body?.center_lng, -180, 180),
    centerLat: num(body?.center_lat, -90, 90),
    zoom: num(body?.zoom, 0, 22),
    basemap,
    visibility,
    allowCopy: body?.allow_copy !== false,
    siteData: countries.length && layers.length ? { countries, layers } : null,
  };
}

export const listMine = wrap(async (_req, res) => res.json(await maps.myMaps(res.locals.mapperId)));
export const getMine = wrap(async (req, res) => res.json(await maps.myMap(res.locals.mapperId, readId(req.params.id))));
export const createMine = wrap(async (req, res) => {
  rateLimit(`newmap|${res.locals.mapperId}`, 30, 60 * MINUTE, 'Too many new maps at once. Try again later.');
  res.status(201).json(await maps.createMap(res.locals.mapperId, readMap(req.body)));
});
export const updateMine = wrap(async (req, res) => res.json(await maps.updateMap(res.locals.mapperId, readId(req.params.id), readMap(req.body))));
// POST /api/community/maps/k3Xp9QaZ2m/copy → a new draft in "My maps", crediting the original
export const copyMap = wrap(async (req, res) => {
  const slug = str(req.params.slug);
  if (!/^[A-Za-z0-9]{6,16}$/.test(slug)) throw AppError.notFound('This map does not exist');
  rateLimit(`newmap|${res.locals.mapperId}`, 30, 60 * MINUTE, 'Too many new maps at once. Try again later.');
  res.status(201).json(await maps.copyMap(res.locals.mapperId, slug));
});
export const deleteMine = wrap(async (req, res) => {
  await maps.deleteMap(res.locals.mapperId, readId(req.params.id));
  res.status(204).end();
});

// ---------- Public ----------

// GET /api/community/maps?q=&sort=new|popular&page=1
export const gallery = wrap(async (req, res) => {
  const q = str(req.query.q).slice(0, 100) || null;
  const sort = req.query.sort === 'popular' ? 'popular' : 'new';
  const page = Math.max(1, Math.min(500, Number(req.query.page) || 1));
  const limit = 24;
  res.set('Cache-Control', 'public, max-age=30');
  res.json(await maps.gallery({ q, sort, limit, offset: (page - 1) * limit }));
});

// GET /api/community/maps/k3Xp9QaZ2m
export const shared = wrap(async (req, res) => {
  const slug = str(req.params.slug);
  if (!/^[A-Za-z0-9]{6,16}$/.test(slug)) throw AppError.notFound('This map does not exist');
  res.json(await maps.sharedMap(slug));
});

// GET /api/community/mappers/username
export const profile = wrap(async (req, res) => {
  res.json(await maps.profile(str(req.params.username)));
});

// ---------- Admin (moderation) ----------

export const adminMaps = wrap(async (req, res) => res.json(await repo.findAllMapsForAdmin(str(req.query.q) || null)));
export const adminHideMap = wrap(async (req, res) => {
  if (!(await repo.setMapHidden(readId(req.params.id), req.body?.hidden === true))) throw AppError.notFound('Map not found');
  res.status(204).end();
});
export const adminMappers = wrap(async (req, res) => res.json(await repo.findMappersForAdmin(str(req.query.q) || null)));
export const adminDisableMapper = wrap(async (req, res) => {
  if (!(await repo.setMapperDisabled(readId(req.params.id), req.body?.disabled === true))) throw AppError.notFound('Map maker not found');
  res.status(204).end();
});
