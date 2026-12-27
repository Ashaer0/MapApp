import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import * as repo from '../repositories/community.repository';
import { makeToken, secret } from './community.auth.service';
import { AppError } from '../utils/AppError';
import { xLink } from '../utils/socials';
import type { Provider } from '../types/community.types';

// "Continue with Google / X": the map maker logs in (or signs up) with that account, or links it to theirs.
//
// The flow (OAuth 2): the browser goes to /start here → Google / X asks them to allow it → back to /callback here
// with a code → we swap the code for their account's id → back to the site with a login.
// Set in .env, from the app you make at Google Cloud / X Developer (its "callback URL" is shown in the comments below):
//   GOOGLE_CLIENT_ID  GOOGLE_CLIENT_SECRET   callback: <API_URL>/api/community/auth/oauth/google/callback
//   X_CLIENT_ID       X_CLIENT_SECRET        callback: <API_URL>/api/community/auth/oauth/x/callback
//   API_URL = the backend's public address, e.g. https://api.w3map.net
// A provider without its two keys is simply not offered.

interface ProviderConfig {
  authorize: string;
  token: string;
  scope: string;
  id?: string;
  secret?: string;
}

function config(provider: Provider): ProviderConfig {
  return provider === 'google'
    ? {
        authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
        token: 'https://oauth2.googleapis.com/token',
        scope: 'openid email profile',
        id: process.env.GOOGLE_CLIENT_ID,
        secret: process.env.GOOGLE_CLIENT_SECRET,
      }
    : {
        authorize: 'https://x.com/i/oauth2/authorize',
        token: 'https://api.x.com/2/oauth2/token',
        scope: 'users.read tweet.read', // X needs tweet.read to read the user; nothing is posted
        id: process.env.X_CLIENT_ID,
        secret: process.env.X_CLIENT_SECRET,
      };
}

export function enabledProviders(): Provider[] {
  return (['google', 'x'] as const).filter((p) => config(p).id && config(p).secret);
}

const callbackUrl = (apiUrl: string, provider: Provider) => `${apiUrl}/api/community/auth/oauth/${provider}/callback`;
const b64url = (buf: Buffer) => buf.toString('base64url');

// ---------- Linking from "My account": a short ticket, because the login is not sent on a page change ----------

export function makeLinkTicket(mapperId: number, tokenVersion: number): string {
  return jwt.sign({ purpose: 'oauth-link', mapperId, tv: tokenVersion }, secret(), { expiresIn: '5m' });
}

async function readLinkTicket(ticket: string): Promise<number> {
  let p: { purpose?: unknown; mapperId?: unknown; tv?: unknown };
  try {
    p = jwt.verify(ticket, secret()) as typeof p;
  } catch {
    throw AppError.badRequest('This link expired. Try again from My account.');
  }
  if (p.purpose !== 'oauth-link' || !Number.isInteger(p.mapperId)) throw AppError.badRequest('This link is not valid');
  const user = await repo.findAuthById(p.mapperId as number);
  if (!user || user.disabled || user.token_version !== p.tv) throw AppError.badRequest('Please log in again');
  return user.id;
}

// ---------- Start: where to send the browser, and the cookie that ties the answer to this browser ----------

export interface Started {
  url: string;
  cookie: string; // nonce.pkce-verifier, kept in an HttpOnly cookie for 10 minutes
}

export async function start(provider: Provider, apiUrl: string, ticket: string | null): Promise<Started> {
  const c = config(provider);
  if (!c.id || !c.secret) throw AppError.notFound('This login is not set up');
  const linkTo = ticket ? await readLinkTicket(ticket) : null;
  const nonce = b64url(randomBytes(16));
  const verifier = b64url(randomBytes(32));
  // What we need back at the callback, signed so it can't be changed on the way
  const state = jwt.sign({ purpose: 'oauth-state', provider, nonce, linkTo }, secret(), { expiresIn: '10m' });
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: c.id,
    redirect_uri: callbackUrl(apiUrl, provider),
    scope: c.scope,
    state,
    code_challenge: b64url(createHash('sha256').update(verifier).digest()),
    code_challenge_method: 'S256',
  });
  if (provider === 'google') params.set('prompt', 'select_account');
  return { url: `${c.authorize}?${params}`, cookie: `${nonce}.${verifier}` };
}

// ---------- Callback ----------

interface Account {
  id: string; // never changes at the provider
  email: string | null; // only a confirmed Google email
  name: string | null;
  handle: string | null; // X @username, or the Google email: shown on the account page
  username: string | null; // X @username: becomes the username of a new account when free
}

async function fetchJson(url: string, init: RequestInit): Promise<Record<string, unknown>> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    console.error(`[oauth] ${url} answered ${res.status}:`, JSON.stringify(body).slice(0, 300));
    throw AppError.badRequest('Could not finish logging in. Try again.');
  }
  return body;
}

async function fetchAccount(provider: Provider, apiUrl: string, code: string, verifier: string): Promise<Account> {
  const c = config(provider);
  const form = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: callbackUrl(apiUrl, provider), code_verifier: verifier });
  const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded' };
  if (provider === 'google') {
    form.set('client_id', c.id!);
    form.set('client_secret', c.secret!);
  } else {
    form.set('client_id', c.id!);
    headers.Authorization = `Basic ${Buffer.from(`${c.id}:${c.secret}`).toString('base64')}`;
  }
  const token = await fetchJson(c.token, { method: 'POST', headers, body: form });
  const access = typeof token.access_token === 'string' ? token.access_token : '';
  if (!access) throw AppError.badRequest('Could not finish logging in. Try again.');

  if (provider === 'google') {
    const u = await fetchJson('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${access}` } });
    if (typeof u.sub !== 'string') throw AppError.badRequest('Could not read your Google account');
    const email = u.email_verified === true && typeof u.email === 'string' ? u.email.toLowerCase() : null;
    return { id: u.sub, email, name: typeof u.name === 'string' ? u.name : null, handle: email, username: null };
  }
  const u = (await fetchJson('https://api.x.com/2/users/me', { headers: { Authorization: `Bearer ${access}` } })).data as Record<string, unknown> | undefined;
  if (!u || typeof u.id !== 'string') throw AppError.badRequest('Could not read your X account');
  const handle = typeof u.username === 'string' ? u.username : null;
  return { id: u.id, email: null, name: typeof u.name === 'string' ? u.name : null, handle, username: handle };
}

// A free username for a new account, from their X name, Google email or name: "sara_maps", "sara_maps2"…
async function freeUsername(account: Account): Promise<string> {
  const from = account.username ?? account.email?.split('@')[0] ?? account.name ?? 'mapper';
  let base = from.replace(/[^A-Za-z0-9_]/g, '').slice(0, 26);
  if (base.length < 3) base = `mapper${base}`;
  for (let i = 0; i < 50; i++) {
    const name = i === 0 ? base : `${base}${i + 1}`;
    if (!(await repo.usernameTaken(name))) return name;
  }
  return `${base.slice(0, 20)}${randomBytes(3).toString('hex')}`;
}

export interface Finished {
  token?: string;
  username?: string;
  isNew?: boolean;
  linked?: Provider;
}

export async function finish(provider: Provider, apiUrl: string, code: string, state: string, cookie: string | undefined): Promise<Finished> {
  let s: { purpose?: unknown; provider?: unknown; nonce?: unknown; linkTo?: unknown };
  try {
    s = jwt.verify(state, secret()) as typeof s;
  } catch {
    throw AppError.badRequest('This login took too long. Try again.');
  }
  const [nonce, verifier] = (cookie ?? '').split('.');
  // The answer must come back to the same browser that started it (stops someone logging you into their account)
  if (s.purpose !== 'oauth-state' || s.provider !== provider || !nonce || !verifier || s.nonce !== nonce)
    throw AppError.badRequest('This login could not be checked. Try again in the same browser.');

  const account = await fetchAccount(provider, apiUrl, code, verifier);
  const label = provider === 'google' ? 'Google' : 'X';
  const owner = await repo.findIdentity(provider, account.id);

  // Linking to the logged-in map maker
  if (Number.isInteger(s.linkTo)) {
    const me = s.linkTo as number;
    if (owner && owner !== me) throw AppError.conflict(`This ${label} account is already linked to another map maker`);
    if (!owner) {
      if (await repo.hasIdentity(me, provider)) throw AppError.conflict(`Unlink your other ${label} account first`);
      await repo.insertIdentity(provider, account.id, me, account.handle);
    } else await repo.updateIdentityHandle(provider, account.id, account.handle);
    if (provider === 'x' && account.handle) await repo.setSocialIfEmpty(me, 'x', xLink(account.handle));
    return { linked: provider };
  }

  // Logging in
  let mapperId = owner;
  let isNew = false;
  if (mapperId) await repo.updateIdentityHandle(provider, account.id, account.handle);
  if (!mapperId && account.email) {
    // Google confirmed this email: it is the same person as the account with that email
    const byEmail = await repo.findByEmail(account.email);
    if (byEmail && !(await repo.hasIdentity(byEmail.id, provider))) {
      await repo.insertIdentity(provider, account.id, byEmail.id, account.handle);
      // Never confirmed: whoever made it may not own the email. Their password goes (the owner can choose a new one).
      if (!byEmail.email_verified_at) await repo.clearPassword(byEmail.id);
      await repo.markVerified(byEmail.id);
      mapperId = byEmail.id;
    }
  }
  if (!mapperId) {
    const socials: Record<string, string> = provider === 'x' && account.handle ? { x: xLink(account.handle) } : {};
    mapperId = await repo.insertSocialMapper(account.email, await freeUsername(account), account.name, socials);
    await repo.insertIdentity(provider, account.id, mapperId, account.handle);
    isNew = true;
  }
  const user = await repo.findAuthById(mapperId);
  if (!user || user.disabled) throw AppError.forbidden('This account is switched off');
  await repo.touchLogin(user.id);
  return { token: makeToken(user), username: user.username, isNew };
}

// ---------- Unlinking ----------

export async function unlink(mapperId: number, provider: Provider): Promise<void> {
  const user = await repo.findAuthById(mapperId);
  if (!user) throw AppError.unauthorized('Please log in again');
  // Keep at least one way in
  if (!user.password_hash && (await repo.countIdentities(mapperId)) <= 1)
    throw AppError.badRequest('Choose a password first (below), so you can still log in without it');
  if (!(await repo.deleteIdentity(mapperId, provider))) throw AppError.notFound('Not linked');
}
