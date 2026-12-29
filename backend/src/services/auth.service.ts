import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import * as adminsRepository from '../repositories/admins.repository';
import type { Role, UserAuth } from '../types/users.types';
import { AppError } from '../utils/AppError';

function getSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('JWT_SECRET is missing in .env (needs at least 16 characters)');
  }
  return secret;
}

export const MIN_PASSWORD = 8;

// ---------- Too many wrong passwords ----------
// After 8 wrong tries for one username from one address, that pair waits 15 minutes.
const MAX_FAILS = 8;
const LOCK_MS = 15 * 60_000;
const fails = new Map<string, { count: number; until: number }>();

function checkNotLocked(key: string) {
  const entry = fails.get(key);
  if (entry && entry.count >= MAX_FAILS && entry.until > Date.now()) {
    const minutes = Math.ceil((entry.until - Date.now()) / 60_000);
    throw new AppError(429, `Too many wrong passwords. Try again in ${minutes} minute(s).`);
  }
}

function recordFail(key: string) {
  const entry = fails.get(key);
  const fresh = !entry || entry.until <= Date.now();
  fails.set(key, { count: fresh ? 1 : entry.count + 1, until: Date.now() + LOCK_MS });
  if (fails.size > 10_000) fails.clear(); // a flood of made-up usernames: forget rather than fill the memory
}

// Checks username + password. Returns a token the user sends with every request.
export async function login(username: string, password: string, ip: string) {
  const key = `${ip}|${username.toLowerCase()}`;
  checkNotLocked(key);

  const admin = await adminsRepository.findByUsername(username);

  // Same message for "wrong username" and "wrong password", so attackers can't guess usernames
  if (!admin || !(await bcrypt.compare(password, admin.password_hash))) {
    recordFail(key);
    throw AppError.unauthorized('Wrong username or password');
  }
  if (admin.disabled) throw AppError.forbidden('This account is switched off. Ask an admin.');

  fails.delete(key);
  await adminsRepository.touchLogin(admin.id);
  return { token: makeToken(admin), username: admin.username, role: admin.role };
}

function makeToken(user: Pick<UserAuth, 'id' | 'token_version'>) {
  return jwt.sign({ adminId: user.id, tv: user.token_version }, getSecret(), { expiresIn: '1d' });
}

// ---------- Checking a token on every request ----------
// The account is read again (at most every 15 s), so a role change, a switched-off account
// or a new password counts right away, not only when the token runs out.
const CACHE_MS = 15_000;
const cache = new Map<number, { user: UserAuth | null; at: number }>();

export function forgetUser(id: number) {
  cache.delete(id);
}

async function loadUser(id: number): Promise<UserAuth | null> {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.user;
  const user = await adminsRepository.findAuthById(id);
  cache.set(id, { user, at: Date.now() });
  return user;
}

// Reads a token and returns its user. Throws 401 if the token is fake, expired or no longer valid.
export async function verifyToken(token: string): Promise<UserAuth> {
  let payload: { adminId: number; tv?: number };
  try {
    payload = jwt.verify(token, getSecret()) as { adminId: number; tv?: number };
    // A map maker's token (made with another key, but just in case) or anything else without an admin id is refused
    if (!Number.isInteger(payload.adminId)) throw new Error('not an admin token');
  } catch {
    throw AppError.unauthorized('Please log in again');
  }
  const user = await loadUser(payload.adminId);
  // Tokens from before roles existed have no "tv": they count as version 0
  if (!user || user.disabled || (payload.tv ?? 0) !== user.token_version) {
    throw AppError.unauthorized('Please log in again');
  }
  return user;
}

// ---------- My account ----------

export async function changeOwnPassword(id: number, current: string, next: string) {
  const hash = await adminsRepository.findPasswordHash(id);
  if (!hash || !(await bcrypt.compare(current, hash))) throw AppError.badRequest('The current password is wrong');
  checkPassword(next);
  await adminsRepository.setPassword(id, await bcrypt.hash(next, 10));
  forgetUser(id);
  // The old token stopped working: give a new one so this browser stays logged in
  const user = await adminsRepository.findAuthById(id);
  return { token: makeToken(user!) };
}

export function checkPassword(password: string) {
  if (password.length < MIN_PASSWORD) throw AppError.badRequest(`The password needs at least ${MIN_PASSWORD} characters`);
  if (password.length > 200) throw AppError.badRequest('The password is too long');
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}

// Used by the create-admin script
export async function createAdmin(username: string, password: string, role: Role = 'admin') {
  return adminsRepository.insert(username, await hashPassword(password), role);
}
