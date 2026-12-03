import { api } from './client'
import type { AdminArticle, Article, ArticleInput, ArticleSummary } from '../types'

// ---------- For visitors ----------

export async function fetchArticles(): Promise<ArticleSummary[]> {
  const { data } = await api.get<ArticleSummary[]>('/articles')
  return data
}

export async function fetchArticle(id: number): Promise<Article> {
  const { data } = await api.get<Article>(`/articles/${id}`)
  return data
}

// The path saved in the article text for a picture. Without the backend's address, so it keeps working if that changes.
export const imagePath = (id: number) => `/api/articles/images/${id}`

// A path from the text → an address the browser can load.
// On your computer VITE_API_URL is empty ("/api/…" goes through Vite's proxy); online it's the backend's address.
export function resolveImageSrc(src: string): string {
  return src.startsWith('/api/') ? `${import.meta.env.VITE_API_URL ?? ''}${src}` : src
}

export const imageUrl = (id: number) => resolveImageSrc(imagePath(id))

// ---------- For the admin (the token is added by client.ts) ----------

export async function fetchAdminArticles(): Promise<AdminArticle[]> {
  const { data } = await api.get<AdminArticle[]>('/articles/admin')
  return data
}

export async function createArticle(input: ArticleInput): Promise<AdminArticle> {
  const { data } = await api.post<AdminArticle>('/articles', input)
  return data
}

export async function updateArticle(id: number, input: ArticleInput): Promise<AdminArticle> {
  const { data } = await api.put<AdminArticle>(`/articles/${id}`, input)
  return data
}

export async function deleteArticle(id: number): Promise<void> {
  await api.delete(`/articles/${id}`)
}

// Uploads a picture (cover or inside the text) and returns its id
export async function uploadArticleImage(file: File): Promise<number> {
  const form = new FormData()
  form.append('file', file)
  const { data } = await api.post<{ id: number }>('/articles/images', form)
  return data.id
}
