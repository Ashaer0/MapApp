import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import * as repo from '../repositories/community.repository';
import { sendMail, siteUrl } from '../utils/mailer';
import { AppError } from '../utils/AppError';

// Mapper logins use their own key (made from JWT_SECRET), so a mapper's token can never open the admin.
export function secret(): string {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) throw new Error('JWT_SECRET is missing in .env (needs at least 16 characters)');
  return createHash('sha256').update(`${s}|community-mappers`).digest('hex');
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
export const MIN_PASSWORD = 8;

export function checkPassword(password: string) {
  if (password.length < MIN_PASSWORD) throw AppError.badRequest(`The password needs at least ${MIN_PASSWORD} characters`);
  if (password.length > 200) throw AppError.badRequest('The password is too long');
}

export function makeToken(user: { id: number; token_version: number }) {
  return jwt.sign({ mapperId: user.id, tv: user.token_version }, secret(), { expiresIn: '30d' });
}

// ---------- Emails ----------

async function sendLink(mapper: { id: number; email: string; username: string }, kind: 'verify' | 'reset') {
  const token = randomBytes(32).toString('base64url');
  await repo.insertToken(hash(token), mapper.id, kind, kind === 'verify' ? 48 : 2);
  const link = `${siteUrl()}/community/${kind === 'verify' ? 'verify' : 'reset'}?token=${token}`;
  const [subject, line, action, note] =
    kind === 'verify'
      ? ['Confirm your email', `Welcome to the map makers community, ${mapper.username}!`, 'Confirm my email', 'The link works for 48 hours.']
      : ['Choose a new password', `Someone (hopefully you) asked for a new password for ${mapper.username}.`, 'Choose a new password', 'The link works for 2 hours. If you did not ask for it, ignore this email.'];
  const text = `${line}\n\n${action}: ${link}\n\n${note}`;
  const html = `<p>${line}</p><p><a href="${link}" style="display:inline-block;padding:10px 18px;background:#c8102e;color:#fff;border-radius:6px;text-decoration:none">${action}</a></p><p style="color:#666">${note}<br>${link}</p>`;
  await sendMail(mapper.email, subject, text, html);
}

// ---------- Sign up, confirm, log in ----------

export async function register(email: string, username: string, password: string) {
  checkPassword(password);
  if (await repo.usernameTaken(username)) throw AppError.conflict('This username is already taken');
  const existing = await repo.findByEmail(email);
  if (existing) {
    // Not confirmed yet: send the link again instead of saying the email is used
    if (!existing.email_verified_at) await resendVerification(email);
    throw AppError.conflict('An account with this email already exists. Log in, or use "Forgot password".');
  }
  const id = await repo.insertMapper(email, username, await bcrypt.hash(password, 10));
  await sendLink({ id, email, username }, 'verify');
}

export async function verifyEmail(token: string) {
  const id = await repo.useToken(hash(token), 'verify');
  if (!id) throw AppError.badRequest('This link is not valid anymore. Log in to get a new one.');
  await repo.markVerified(id);
  const user = await repo.findAuthById(id);
  if (!user || user.disabled) throw AppError.forbidden('This account is switched off');
  await repo.touchLogin(id);
  return { token: makeToken(user), username: user.username };
}

// Always answers the same way, so nobody can find out which emails have an account
export async function resendVerification(email: string) {
  const user = await repo.findByEmail(email);
  if (!user || user.email_verified_at || user.disabled) return;
  const last = await repo.lastTokenAt(user.id, 'verify');
  if (last && Date.now() - last.getTime() < 60_000) return; // at most one email a minute
  await sendLink({ ...user, email }, 'verify');
}

export async function login(loginName: string, password: string) {
  const user = await repo.findAuthByLogin(loginName);
  if (user && !user.password_hash && !user.disabled)
    throw AppError.unauthorized('This account logs in with Google or X: use the button below. (You can add a password in My account.)');
  if (!user || !user.password_hash || !(await bcrypt.compare(password, user.password_hash))) throw AppError.unauthorized('Wrong email/username or password');
  if (user.disabled) throw AppError.forbidden('This account is switched off');
  if (!user.email_verified_at) {
    if (user.email) await resendVerification(user.email);
    throw new AppError(403, 'Confirm your email first: we sent you a link (check the spam folder too).', { code: 'unverified' });
  }
  await repo.touchLogin(user.id);
  return { token: makeToken(user), username: user.username };
}

export async function forgotPassword(email: string) {
  const user = await repo.findByEmail(email);
  if (!user || user.disabled) return;
  const last = await repo.lastTokenAt(user.id, 'reset');
  if (last && Date.now() - last.getTime() < 60_000) return;
  await sendLink({ ...user, email }, 'reset');
}

// A new password from the email link. Also confirms the email (they got the email) and logs out everywhere else.
export async function resetPassword(token: string, password: string) {
  checkPassword(password);
  const id = await repo.useToken(hash(token), 'reset');
  if (!id) throw AppError.badRequest('This link is not valid anymore. Ask for a new one.');
  await repo.setPassword(id, await bcrypt.hash(password, 10));
  await repo.markVerified(id);
  const user = await repo.findAuthById(id);
  if (!user || user.disabled) throw AppError.forbidden('This account is switched off');
  return { token: makeToken(user), username: user.username };
}

// ---------- Checking a login on each request ----------

export async function verifyToken(token: string): Promise<number> {
  let payload: { mapperId?: unknown; tv?: unknown };
  try {
    payload = jwt.verify(token, secret()) as { mapperId?: unknown; tv?: unknown };
  } catch {
    throw AppError.unauthorized('Please log in again');
  }
  if (!Number.isInteger(payload.mapperId)) throw AppError.unauthorized('Please log in again');
  const user = await repo.findAuthById(payload.mapperId as number);
  if (!user || user.disabled || !user.email_verified_at || payload.tv !== user.token_version) throw AppError.unauthorized('Please log in again');
  return user.id;
}

// ---------- My account ----------

// An account made with Google / X has no password yet: its first one needs no "current password"
export async function changePassword(id: number, current: string, next: string) {
  const user = await repo.findAuthById(id);
  if (!user) throw AppError.unauthorized('Please log in again');
  if (user.password_hash && !(await bcrypt.compare(current, user.password_hash))) throw AppError.badRequest('The current password is wrong');
  checkPassword(next);
  await repo.setPassword(id, await bcrypt.hash(next, 10));
  return { token: makeToken((await repo.findAuthById(id))!) };
}
