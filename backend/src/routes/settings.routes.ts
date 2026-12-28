import { Router } from 'express';
import { getEmailSettings, removeEmailSettings, saveEmailSettings, sendTestEmail } from '../controllers/emailSettings.controller';
import { requireAdmin } from '../utils/requireAdmin';

// The site's settings: admins only
export const settingsRoutes = Router();

settingsRoutes.use(requireAdmin);
settingsRoutes.get('/email', getEmailSettings);
settingsRoutes.put('/email', saveEmailSettings);
settingsRoutes.delete('/email', removeEmailSettings);
settingsRoutes.post('/email/test', sendTestEmail);
