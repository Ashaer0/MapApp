import type { Request, Response, NextFunction } from 'express';
import * as authService from '../services/auth.service';
import { AppError } from '../utils/AppError';

// POST /api/auth/login  { username, password }
export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
      throw AppError.badRequest('username and password are required');
    }

    const result = await authService.login(username.trim(), password, req.ip ?? '');
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// GET /api/auth/me — who is logged in, and their role (the admin page shows only their tabs)
export function me(_req: Request, res: Response) {
  res.json({ id: res.locals.adminId, role: res.locals.role, username: res.locals.username });
}

// POST /api/auth/password  { current, password } — change my own password. Returns a new token.
export async function changePassword(req: Request, res: Response, next: NextFunction) {
  try {
    const current = typeof req.body?.current === 'string' ? req.body.current : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    res.json(await authService.changeOwnPassword(res.locals.adminId, current, password));
  } catch (err) {
    next(err);
  }
}
