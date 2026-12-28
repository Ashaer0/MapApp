import type { NextFunction, Request, Response } from 'express';
import { verifyToken } from '../services/community.auth.service';
import { AppError } from './AppError';

// Before a route only a logged-in map maker may use. Saves their id in res.locals.mapperId.
// The token comes in "X-Mapper-Token" (not Authorization, which is the admin's), so both logins can live in one browser.
export function requireMapper(req: Request, res: Response, next: NextFunction) {
  const token = req.get('x-mapper-token') ?? '';
  if (!token) return next(AppError.unauthorized('Please log in'));
  verifyToken(token)
    .then((id) => {
      res.locals.mapperId = id;
      next();
    })
    .catch(next);
}
