import { Router } from 'express';
import {
  createArticle,
  deleteArticle,
  getAllArticles,
  getArticleForAdmin,
  getPublishedArticle,
  getPublishedArticles,
  updateArticle,
} from '../controllers/articles.controller';
import { getImage } from '../controllers/images.controller';
import { requireAdmin } from '../utils/requireAdmin';

export const articlesRoutes = Router();

// The fixed paths ('/admin', '/images') come before '/:id', or "admin" would be read as an id
// (Pictures have their own address now: /api/images, see images.routes.ts)

// Admin only
articlesRoutes.get('/admin', requireAdmin, getAllArticles);
articlesRoutes.get('/admin/:id', requireAdmin, getArticleForAdmin);
articlesRoutes.post('/', requireAdmin, createArticle);
articlesRoutes.put('/:id', requireAdmin, updateArticle);
articlesRoutes.delete('/:id', requireAdmin, deleteArticle);

// Public
articlesRoutes.get('/', getPublishedArticles);
// The old picture address, from before pictures got their own: texts written before still have it,
// and other sites may link to it. Keep it: it shows the same picture as /api/images/:id
articlesRoutes.get('/images/:id', getImage);
articlesRoutes.get('/:id', getPublishedArticle);