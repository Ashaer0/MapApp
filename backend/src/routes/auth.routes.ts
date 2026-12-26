import { Router } from 'express';
import { changePassword, login, me } from '../controllers/auth.controller';
import { requireWriter } from '../utils/requireAdmin';

export const authRoutes = Router();

authRoutes.post('/login', login);
authRoutes.get('/me', requireWriter, me); // any team member
authRoutes.post('/password', requireWriter, changePassword);
