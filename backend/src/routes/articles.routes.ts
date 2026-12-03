// articles: URL definitions + middlewares (auth, upload). No logic.
import { Router } from 'express';
import {
  createArticle,
  deleteArticle,
  getAdminArticle,
  getAdminArticles,
  getArticle,
  getArticles,
  getImage,
  updateArticle,
  uploadImage,
} from '../controllers/articles.controller';
import { requireAdmin } from '../utils/requireAdmin';
import { upload } from '../utils/upload';

export const articlesRoutes = Router();

// Public
articlesRoutes.get('/', getArticles);
articlesRoutes.get('/images/:id', getImage); // before '/:id', or "images" would be read as an id

// Admin only. requireAdmin runs first, so files from strangers are never read.
articlesRoutes.get('/admin', requireAdmin, getAdminArticles);
articlesRoutes.get('/admin/:id', requireAdmin, getAdminArticle);
articlesRoutes.post('/images', requireAdmin, upload.single('file'), uploadImage);
articlesRoutes.post('/', requireAdmin, createArticle);
articlesRoutes.put('/:id', requireAdmin, updateArticle);
articlesRoutes.delete('/:id', requireAdmin, deleteArticle);

// Public (last: '/:id' would catch the paths above)
articlesRoutes.get('/:id', getArticle);
