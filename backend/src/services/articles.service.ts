import * as articlesRepository from '../repositories/articles.repository';
import * as imagesRepository from '../repositories/images.repository';
import type { ArticleFilters, ArticleInput } from '../types/articles.types';
import { AppError } from '../utils/AppError';
import { cleanArticleHtml, imageIdsIn, isEmptyHtml } from '../utils/articleHtml';
import { checkCountry } from './countries.service';

// ---------- Visitors ----------

export async function getPublishedArticles(filters: ArticleFilters) {
  return articlesRepository.findPublished(filters);
}

// A draft is "not found" for visitors: they must not know it exists
export async function getPublishedArticle(id: number) {
  const article = await articlesRepository.findById(id);
  if (!article || article.status !== 'published') throw AppError.notFound('Article not found');
  return article;
}

// ---------- Admin ----------

export async function getAllArticles() {
  return articlesRepository.findAllForAdmin();
}

export async function getArticle(id: number) {
  const article = await articlesRepository.findById(id);
  if (!article) throw AppError.notFound('Article not found');
  return article;
}

export async function createArticle(input: ArticleInput, adminId: number) {
  const clean = await checkArticle(input);
  const id = await articlesRepository.insert(clean, adminId);
  return articlesRepository.findById(id);
}

export async function updateArticle(id: number, input: ArticleInput) {
  const clean = await checkArticle(input);
  if ((await articlesRepository.update(id, clean)) === 0) throw AppError.notFound('Article not found');
  return articlesRepository.findById(id);
}

export async function deleteArticle(id: number) {
  if ((await articlesRepository.deleteById(id)) === 0) throw AppError.notFound('Article not found');
  // Its pictures are removed later by deleteUnusedImages (after a day)
}

// Used by create and update: cleans the text and checks the country and the pictures
async function checkArticle(input: ArticleInput): Promise<ArticleInput> {
  const body = cleanArticleHtml(input.body);
  if (isEmptyHtml(body)) throw AppError.badRequest('Write the article text');

  if (input.countryCode) await checkCountry(input.countryCode);
  if (input.coverImageId !== null && !(await imagesRepository.imageExists(input.coverImageId))) {
    throw AppError.badRequest('The cover picture does not exist. Upload it again.');
  }
  for (const imageId of imageIdsIn(body)) {
    if (!(await imagesRepository.imageExists(imageId))) {
      throw AppError.badRequest('A picture in the text does not exist anymore. Remove it and upload it again.');
    }
  }
  return { ...input, body };
}