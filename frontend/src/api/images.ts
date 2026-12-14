// The site's pictures: articles, history stories and event cards all use these.
import { api } from './client'

// The backend's address ('' on your computer, https://api.w3map.net online)
const API_BASE = import.meta.env.VITE_API_URL ?? ''

// The address of a picture, for <img src>
export function imageUrl(id: number): string {
  return `${API_BASE}/api/images/${id}`
}

// Uploads a picture → its id
export async function uploadImage(file: File): Promise<number> {
  const form = new FormData()
  form.append('file', file)
  const { data } = await api.post<{ id: number; url: string }>('/images', form)
  return data.id
}

// Texts (articles, "Why" of history stories) are saved with short picture addresses (src="/api/images/12"),
// so they keep working if the backend's address changes. The browser needs the full address to show them:
// toEditorHtml adds it (before showing or editing), toSavedHtml removes it again (before saving).
// They work on any "/api/…" picture, also the old address "/api/articles/images/12" in older texts.
export function toEditorHtml(html: string): string {
  return API_BASE === '' ? html : html.replaceAll('src="/api/', `src="${API_BASE}/api/`)
}
export function toSavedHtml(html: string): string {
  return API_BASE === '' ? html : html.replaceAll(`src="${API_BASE}/api/`, 'src="/api/')
}