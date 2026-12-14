// Calls for the articles: the public list and page, and the admin's writing tools.
import { api } from './client'
import type { Article, ArticleInput, ArticleSummary } from '../types'

// ---------- Admin ----------

export async function fetchAdminArticles(): Promise<ArticleSummary[]> {
  const { data } = await api.get<ArticleSummary[]>('/articles/admin')
  return data
}

// One article with its text, drafts too (for the edit form)
export async function fetchAdminArticle(id: number): Promise<Article> {
  const { data } = await api.get<Article>(`/articles/admin/${id}`)
  return data
}

export async function createArticle(input: ArticleInput): Promise<Article> {
  const { data } = await api.post<Article>('/articles', input)
  return data
}

export async function updateArticle(id: number, input: ArticleInput): Promise<Article> {
  const { data } = await api.put<Article>(`/articles/${id}`, input)
  return data
}

export async function deleteArticle(id: number): Promise<void> {
  await api.delete(`/articles/${id}`)
}

// ---------- Visitors ----------

// Published articles, newest first, 20 per page. country / lang: '' = all.
export async function fetchArticles(country: string, lang: string, page: number): Promise<ArticleSummary[]> {
  const { data } = await api.get<ArticleSummary[]>('/articles', {
    params: { country: country || undefined, lang: lang || undefined, page },
  })
  return data
}

export const ARTICLES_PAGE_SIZE = 20 // the backend sends 20 per page

// One published article with its text
export async function fetchArticle(id: number): Promise<Article> {
  const { data } = await api.get<Article>(`/articles/${id}`)
  return data
}

// The article's address: /articles/12-how-the-frontlines-moved. The number finds it; the words are for
// people and Google (Arabic words stay Arabic). Changing the title later doesn't break old links: only the number counts.
export function articlePath(article: { id: number; title: string }): string {
  const words = article.title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-') // anything that isn't a letter or digit (any language) → "-"
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
  return words ? `/articles/${article.id}-${words}` : `/articles/${article.id}`
}