import { Router } from 'express';
import {
  createLocation,
  deleteLocation,
  deleteManyLocations,
  getLocations,
  getLocationTypes,
  importKml,
  updateLocation,
} from '../controllers/locations.controller';
import { requireEditor } from '../utils/requireAdmin';
import { upload } from '../utils/upload';

export const locationsRoutes = Router();

// Public
locationsRoutes.get('/', getLocations);
locationsRoutes.get('/types', getLocationTypes);

// Admin only. requireEditor runs first, so files from strangers are never read.
locationsRoutes.post('/import', requireEditor, upload.single('file'), importKml);
locationsRoutes.post('/', requireEditor, createLocation); // one location, placed on the map
locationsRoutes.put('/:id', requireEditor, updateLocation); // moved / renamed / other type
locationsRoutes.post('/delete-many', requireEditor, deleteManyLocations); // POST, because a DELETE with a body is often dropped
locationsRoutes.delete('/:id', requireEditor, deleteLocation);