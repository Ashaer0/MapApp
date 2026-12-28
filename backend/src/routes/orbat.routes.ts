import { Router } from 'express';
import { createUnit, deleteUnit, getUnits, setPosition, updateUnit } from '../controllers/orbat.controller';
import { requireEditor } from '../utils/requireAdmin';

export const orbatRoutes = Router();

orbatRoutes.get('/', getUnits); // public: the units on the map and in the Forces panel
orbatRoutes.post('/', requireEditor, createUnit);
orbatRoutes.put('/:id', requireEditor, updateUnit);
orbatRoutes.patch('/:id/position', requireEditor, setPosition);
orbatRoutes.delete('/:id', requireEditor, deleteUnit);
