// articles: reads req, calls service, sends res. No SQL, no business rules.
import type { Request, Response, NextFunction } from 'express';
import * as articlesService from '../services/articles.service';
import { AppError } from '../utils/AppError';
import type { ArticleInput, ArticleLang, ArticleStatus } from '../types/articles.types';

const LANGS: ArticleLang[] = ['en', 'ar'];
const STATUSES: ArticleStatus[] = ['draft', 'published'];
const MAX_TITLE = 300; // the size of the title column
const MAX_SUMMARY = 1000;
const MAX_BODY = 200_000;

// GET /api/articles           → the published articles, both languages
// GET /api/articles?lang=ar   → Arabic only ('en' → English only)
export async function getArticles(req: Request, res: Response, next: NextFunction) {
  try {
    const lang = req.query.lang;
    if (lang !== undefined && lang !== 'en' && lang !== 'ar') throw AppError.badRequest('lang must be en or ar');
    res.json(await articlesService.getPublished(lang ?? null));
  } catch (err) {
    next(err);
  }
}

// GET /api/articles/12 → one published article with its text
export async function getArticle(req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await articlesService.getPublishedById(readId(req.params.id)));
  } catch (err) {
    next(err);
  }
}

// GET /api/articles/admin (admin) → every article, drafts too
export async function getAdminArticles(_req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await articlesService.getAll());
  } catch (err) {
    next(err);
  }
}

// GET /api/articles/admin/12 (admin) → one article, even a draft (to preview it)
export async function getAdminArticle(req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await articlesService.getById(readId(req.params.id)));
  } catch (err) {
    next(err);
  }
}

// POST /api/articles (admin) { title, summary, body, lang, cover_image_id, status }
export async function createArticle(req: Request, res: Response, next: NextFunction) {
  try {
    const adminId = typeof res.locals.adminId === 'number' ? res.locals.adminId : null;
    res.status(201).json(await articlesService.create(readInput(req.body), adminId));
  } catch (err) {
    next(err);
  }
}

// PUT /api/articles/12 (admin) — same body as POST
export async function updateArticle(req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await articlesService.update(readId(req.params.id), readInput(req.body)));
  } catch (err) {
    next(err);
  }
}

// DELETE /api/articles/12 (admin)
export async function deleteArticle(req: Request, res: Response, next: NextFunction) {
  try {
    await articlesService.remove(readId(req.params.id));
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

// GET /api/articles/images/5 — a picture of an article (public)
export async function getImage(req: Request, res: Response, next: NextFunction) {
  try {
    const image = await articlesService.getImage(readId(req.params.id));
    res.set({
      'Content-Type': image.content_type,
      'Cache-Control': 'public, max-age=31536000, immutable', // a saved picture never changes
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(image.data);
  } catch (err) {
    next(err);
  }
}

// POST /api/articles/images (admin, multipart form with "file") → { id }
export async function uploadImage(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.file) throw AppError.badRequest('Choose a picture');
    res.status(201).json(await articlesService.uploadImage(req.file.buffer));
  } catch (err) {
    next(err);
  }
}

// Checks what the admin sent and cleans it
function readInput(body: any): ArticleInput {
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const summary = typeof body?.summary === 'string' ? body.summary.trim() : '';
  const text = typeof body?.body === 'string' ? body.body.trim() : '';
  const { lang, status } = body ?? {};
  const cover = body?.cover_image_id ?? null;

  if (!title) throw AppError.badRequest('title is required');
  if (title.length > MAX_TITLE) throw AppError.badRequest(`title is too long (max ${MAX_TITLE} characters)`);
  if (summary.length > MAX_SUMMARY) throw AppError.badRequest(`summary is too long (max ${MAX_SUMMARY} characters)`);
  if (!text) throw AppError.badRequest('The article text is required');
  if (text.length > MAX_BODY) throw AppError.badRequest('The article text is too long');
  if (!LANGS.includes(lang)) throw AppError.badRequest('lang must be en or ar');
  if (!STATUSES.includes(status)) throw AppError.badRequest(`status must be one of: ${STATUSES.join(', ')}`);
  if (cover !== null && (!Number.isInteger(cover) || cover < 1)) throw AppError.badRequest('Invalid cover picture');

  return { title, summary, body: text, lang, status, coverImageId: cover };
}

// The :id in the URL must be a positive whole number
function readId(value: string): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw AppError.badRequest('Invalid id');
  return id;
}
