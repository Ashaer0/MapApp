// articles: business logic. Never touches req/res.
import * as articlesRepository from '../repositories/articles.repository';
import { AppError } from '../utils/AppError';
import { pictureType } from '../utils/kmzPictures';
import { FOREIGN_KEY_VIOLATION } from '../config/db';
import type { ArticleInput } from '../types/articles.types';

export async function getPublished(lang: 'en' | 'ar' | null) {
  return articlesRepository.findPublished(lang);
}

export async function getPublishedById(id: number) {
  const article = await articlesRepository.findPublishedById(id);
  if (!article) throw AppError.notFound('Article not found');
  return article;
}

export async function getAll() {
  return articlesRepository.findAll();
}

export async function getById(id: number) {
  const article = await articlesRepository.findById(id);
  if (!article) throw AppError.notFound('Article not found');
  return article;
}

export async function create(input: ArticleInput, adminId: number | null) {
  return withCoverCheck(() => articlesRepository.insert(input, adminId));
}

export async function update(id: number, input: ArticleInput) {
  const article = await withCoverCheck(() => articlesRepository.update(id, input));
  if (!article) throw AppError.notFound('Article not found');
  return article;
}

export async function remove(id: number) {
  const deleted = await articlesRepository.deleteById(id);
  if (deleted === 0) throw AppError.notFound('Article not found');
}

// A cover id that doesn't exist → a clear 400 instead of a 500
async function withCoverCheck<T>(save: () => Promise<T>): Promise<T> {
  try {
    return await save();
  } catch (err: any) {
    if (err.code === FOREIGN_KEY_VIOLATION) throw AppError.badRequest('This cover picture does not exist');
    throw err;
  }
}

// ---------- Pictures ----------

export async function getImage(id: number) {
  const image = await articlesRepository.findImage(id);
  if (!image) throw AppError.notFound('Picture not found');
  return image;
}

// Checked from its bytes, not its name: only real PNG / JPEG / GIF / WEBP pictures (no SVG: it can hold scripts).
// The size limit (10 MB) is set by the upload middleware.
export async function uploadImage(data: Buffer): Promise<{ id: number }> {
  const contentType = pictureType(data);
  if (!contentType) throw AppError.badRequest('Only PNG, JPEG, GIF or WEBP pictures');
  return { id: await articlesRepository.insertImage(contentType, data) };
}
