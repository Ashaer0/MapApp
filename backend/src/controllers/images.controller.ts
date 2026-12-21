import type { NextFunction, Request, Response } from 'express';
import * as imagesService from '../services/images.service';
import { AppError } from '../utils/AppError';

// GET /api/images/5 — one picture (public)
export async function getImage(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) throw AppError.badRequest('id must be a positive whole number');
    const image = await imagesService.getImage(id);
    res.set({
      'Content-Type': image.content_type,
      'Cache-Control': 'public, max-age=31536000, immutable', // a saved picture never changes: browsers keep it a year
      'X-Content-Type-Options': 'nosniff', // the browser must treat it as the picture type, nothing else
    });
    res.send(image.data);
  } catch (err) {
    next(err);
  }
}

// POST /api/images (multipart form with "file") → { id, url }  (admin only)
export async function uploadImage(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.file) throw AppError.badRequest('Choose a picture');
    res.status(201).json(await imagesService.uploadImage(req.file.buffer));
  } catch (err) {
    next(err);
  }
}