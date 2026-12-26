// news: URL definitions + middlewares (auth, validate). No logic.
import { Router } from 'express';
import { deleteNews, getAdminNews, getNews, updateNewsStatus } from '../controllers/news.controller';
import { requireWriter } from '../utils/requireAdmin';

export const newsRoutes = Router();

// Public
newsRoutes.get('/', getNews);

// Admin only. requireWriter runs first: without a valid token → 401, nothing else runs.
newsRoutes.get('/admin', requireWriter, getAdminNews);
newsRoutes.patch('/:id/status', requireWriter, updateNewsStatus);
newsRoutes.delete('/:id', requireWriter, deleteNews);