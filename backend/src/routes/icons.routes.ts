import { Router } from 'express';
import { getIcon, listIcons, uploadIcon } from '../controllers/icons.controller';
import { requireEditor } from '../utils/requireAdmin';
import { upload } from '../utils/upload';

export const iconsRoutes = Router();

iconsRoutes.get('/', requireEditor, listIcons); // the icon picker's list
iconsRoutes.post('/', requireEditor, upload.single('file'), uploadIcon); // a new picture (requireEditor first: strangers' files are never read)
iconsRoutes.get('/:id', getIcon); // public: the map shows these icons to every visitor