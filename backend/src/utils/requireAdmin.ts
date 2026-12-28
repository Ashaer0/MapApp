import type { Request, Response, NextFunction } from 'express';
import { verifyToken } from '../services/auth.service';
import { hasRole, type Role } from '../types/users.types';
import { AppError } from './AppError';

// Put one of these before any route that needs a logged-in team member:
//   eventsRoutes.post('/', requireEditor, createEvent)
// It checks the "Authorization: Bearer <token>" header and the user's role,
// and saves the user's id and role in res.locals.adminId / res.locals.role.
//   requireWriter — writers, editors and admins (articles, news, picture uploads)
//   requireEditor — editors and admins (the map and everything on it)
//   requireAdmin  — admins only (users, ads)
function requireRole(min: Role) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const header = req.headers.authorization ?? '';
      const token = header.startsWith('Bearer ') ? header.slice(7) : '';
      if (!token) throw AppError.unauthorized('Please log in');

      const user = await verifyToken(token);
      if (!hasRole(user.role, min)) throw AppError.forbidden('Your account is not allowed to do this');
      res.locals.adminId = user.id;
      res.locals.role = user.role;
      res.locals.username = user.username;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export const requireWriter = requireRole('writer');
export const requireEditor = requireRole('editor');
export const requireAdmin = requireRole('admin');
