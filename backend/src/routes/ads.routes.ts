import { Router } from 'express';
import { createAd, deleteAd, getAdminAds, getAds, setAdEnabled, updateAd } from '../controllers/ads.controller';
import { requireAdmin } from '../utils/requireAdmin';

export const adsRoutes = Router();

// Public: the units that are on
adsRoutes.get('/', getAds);

// Admin only ('/admin' before '/:id')
adsRoutes.get('/admin', requireAdmin, getAdminAds);
adsRoutes.post('/', requireAdmin, createAd);
adsRoutes.put('/:id', requireAdmin, updateAd);
adsRoutes.patch('/:id/enabled', requireAdmin, setAdEnabled);
adsRoutes.delete('/:id', requireAdmin, deleteAd);
