import { Router } from 'express';
import * as c from '../controllers/community.controller';
import { requireMapper } from '../utils/requireMapper';
import { requireAdmin } from '../utils/requireAdmin';

// The map makers community: accounts, their maps, the public gallery and the admin's moderation
export const communityRoutes = Router();

communityRoutes.post('/auth/register', c.register);
communityRoutes.post('/auth/verify', c.verify);
communityRoutes.post('/auth/resend', c.resend);
communityRoutes.post('/auth/login', c.login);
communityRoutes.post('/auth/forgot', c.forgot);
communityRoutes.post('/auth/reset', c.reset);
communityRoutes.get('/auth/providers', c.providers);
communityRoutes.get('/auth/oauth/:provider/start', c.oauthStart);
communityRoutes.get('/auth/oauth/:provider/callback', c.oauthCallback);

communityRoutes.get('/me', requireMapper, c.me);
communityRoutes.put('/me', requireMapper, c.updateMe);
communityRoutes.post('/me/password', requireMapper, c.changePassword);
communityRoutes.post('/me/link/:provider', requireMapper, c.linkStart);
communityRoutes.delete('/me/identities/:provider', requireMapper, c.unlink);

communityRoutes.get('/my/maps', requireMapper, c.listMine);
communityRoutes.post('/my/maps', requireMapper, c.createMine);
communityRoutes.get('/my/maps/:id', requireMapper, c.getMine);
communityRoutes.put('/my/maps/:id', requireMapper, c.updateMine);
communityRoutes.delete('/my/maps/:id', requireMapper, c.deleteMine);

communityRoutes.get('/maps', c.gallery);
communityRoutes.get('/maps/:slug', c.shared);
communityRoutes.get('/mappers/:username', c.profile);

communityRoutes.get('/admin/maps', requireAdmin, c.adminMaps);
communityRoutes.patch('/admin/maps/:id/hidden', requireAdmin, c.adminHideMap);
communityRoutes.get('/admin/mappers', requireAdmin, c.adminMappers);
communityRoutes.patch('/admin/mappers/:id/disabled', requireAdmin, c.adminDisableMapper);
