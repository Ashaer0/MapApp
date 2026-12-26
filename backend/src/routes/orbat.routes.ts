import { Router } from 'express';
import { createUnit, deleteUnit, getUnits, setPosition, updateUnit } from '../controllers/orbat.controller';
import { requireAdmin } from '../utils/requireAdmin';

export const orbatRoutes = Router();

orbatRoutes.get('/', getUnits); // public: the units on the map and in the Forces panel
orbatRoutes.post('/', requireAdmin, createUnit);
orbatRoutes.put('/:id', requireAdmin, updateUnit);
orbatRoutes.patch('/:id/position', requireAdmin, setPosition);
orbatRoutes.delete('/:id', requireAdmin, deleteUnit);
