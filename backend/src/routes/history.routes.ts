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
import { requireEditor } from '../utils/requireAdmin';

export const historyRoutes = Router();

// '/admin' comes before '/:id', or "admin" would be read as an id
historyRoutes.get('/admin', requireEditor, getAllStories);
historyRoutes.get('/admin/:id', requireEditor, getStoryForAdmin);
historyRoutes.post('/', requireEditor, createStory);
historyRoutes.put('/:id', requireEditor, updateStory);
historyRoutes.delete('/:id', requireEditor, deleteStory);

// Public. Pictures: /api/images/:id
historyRoutes.get('/', getPublishedStories);
historyRoutes.get('/:id', getPublishedStory);