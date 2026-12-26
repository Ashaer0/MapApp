import { Router } from 'express';
import { createUser, deleteUser, endSessions, listUsers, resetPassword, updateUser } from '../controllers/users.controller';
import { requireAdmin } from '../utils/requireAdmin';

// The team's accounts: admins only
export const usersRoutes = Router();

usersRoutes.use(requireAdmin);
usersRoutes.get('/', listUsers);
usersRoutes.post('/', createUser);
usersRoutes.put('/:id', updateUser);
usersRoutes.post('/:id/password', resetPassword);
usersRoutes.post('/:id/logout', endSessions);
usersRoutes.delete('/:id', deleteUser);
