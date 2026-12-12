import { Router } from 'express';
import {
  createStory,
  deleteStory,
  getAllStories,
  getPublishedStories,
  getPublishedStory,
  getStoryForAdmin,
  updateStory,
} from '../controllers/history.controller';
import { requireAdmin } from '../utils/requireAdmin';

export const historyRoutes = Router();

// '/admin' comes before '/:id', or "admin" would be read as an id
historyRoutes.get('/admin', requireAdmin, getAllStories);
historyRoutes.get('/admin/:id', requireAdmin, getStoryForAdmin);
historyRoutes.post('/', requireAdmin, createStory);
historyRoutes.put('/:id', requireAdmin, updateStory);
historyRoutes.delete('/:id', requireAdmin, deleteStory);

// Public. Pictures use the articles' address: /api/articles/images/:id
historyRoutes.get('/', getPublishedStories);
historyRoutes.get('/:id', getPublishedStory);