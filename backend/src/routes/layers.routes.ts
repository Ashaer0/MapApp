import { Router } from 'express';
import {
  getLayers,
  getTimelineDates,
  getVersionsAt,
  getPublicVersion,
  getAllLayers,
  getLayerVersions,
  saveLayer,
  importLayer,
  deleteLayerVersion,
  setLayerHidden,
} from '../controllers/layers.controller';
import { requireEditor } from '../utils/requireAdmin';
import { upload } from '../utils/upload';

export const layersRoutes = Router();

// Public
layersRoutes.get('/', getLayers);
// The timeline (‹ date ›): the map on a past date
layersRoutes.get('/dates', getTimelineDates);
layersRoutes.get('/at', getVersionsAt); // ?date=2025-03-12
layersRoutes.get('/version/:id', getPublicVersion); // ?v=stamp

// Admin only. requireEditor runs before upload, so files from strangers are never read.
layersRoutes.get('/admin', requireEditor, getAllLayers); // the map editor: hidden layers too
layersRoutes.get('/versions', requireEditor, getLayerVersions);
layersRoutes.post('/', requireEditor, saveLayer); // shapes drawn in the map editor
layersRoutes.post('/import', requireEditor, upload.single('file'), importLayer); // KML / KMZ file
layersRoutes.patch('/visibility', requireEditor, setLayerHidden); // hide / show a layer on the public map
layersRoutes.delete('/:id', requireEditor, deleteLayerVersion);