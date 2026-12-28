import { Router } from 'express';
import { createSide, getSides } from '../controllers/sides.controller';
import { requireEditor } from '../utils/requireAdmin';

export const sidesRoutes = Router();

sidesRoutes.get('/', getSides); // public
sidesRoutes.post('/', requireEditor, createSide); // admin only