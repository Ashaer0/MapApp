import { Router } from 'express';
import { getImage, uploadImage } from '../controllers/images.controller';
import { requireAdmin } from '../utils/requireAdmin';
import { upload } from '../utils/upload';

// The site's pictures: articles, history stories and event cards all use these.
export const imagesRoutes = Router();

imagesRoutes.post('/', requireAdmin, upload.single('file'), uploadImage); // requireAdmin first: strangers' files are never read
imagesRoutes.get('/:id', getImage);