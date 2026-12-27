import type { NextFunction, Request, Response } from 'express';
import * as usersService from '../services/users.service';
import { ROLES, type Role } from '../types/users.types';
import { AppError } from '../utils/AppError';

// GET /api/users
export async function listUsers(_req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await usersService.listUsers());
  } catch (err) {
    next(err);
  }
}

// POST /api/users  { username, password, role, display_name }
export async function createUser(req: Request, res: Response, next: NextFunction) {
  try {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    if (!/^[A-Za-z0-9._-]{3,50}$/.test(username)) {
      throw AppError.badRequest('Username: 3 to 50 letters, numbers, dots, dashes or underscores (no spaces)');
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    res.status(201).json(await usersService.createUser({ username, password, role: readRole(req.body?.role), displayName: readName(req.body?.display_name) }));
  } catch (err) {
    next(err);
  }
}

// PUT /api/users/3  { role, display_name, disabled }
export async function updateUser(req: Request, res: Response, next: NextFunction) {
  try {
    res.json(
      await usersService.updateUser(res.locals.adminId, readId(req.params.id), {
        role: readRole(req.body?.role),
        displayName: readName(req.body?.display_name),
        disabled: req.body?.disabled === true,
      }),
    );
  } catch (err) {
    next(err);
  }
}

// POST /api/users/3/password  { password }
export async function resetPassword(req: Request, res: Response, next: NextFunction) {
  try {
    await usersService.resetPassword(readId(req.params.id), typeof req.body?.password === 'string' ? req.body.password : '');
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

// POST /api/users/3/logout
export async function endSessions(req: Request, res: Response, next: NextFunction) {
  try {
    await usersService.endSessions(readId(req.params.id));
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

// DELETE /api/users/3
export async function deleteUser(req: Request, res: Response, next: NextFunction) {
  try {
    await usersService.deleteUser(res.locals.adminId, readId(req.params.id));
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

function readId(value: unknown): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw AppError.badRequest('Invalid id');
  return id;
}

function readRole(value: unknown): Role {
  if (!ROLES.includes(value as Role)) throw AppError.badRequest(`Role must be one of ${ROLES.join(', ')}`);
  return value as Role;
}

function readName(value: unknown): string | null {
  const name = typeof value === 'string' ? value.trim() : '';
  if (name.length > 100) throw AppError.badRequest('Name is too long (max 100 characters)');
  return name || null;
}
