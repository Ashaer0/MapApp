// What every visitor sees (no login needed)
import { api } from './client'
import type {
  AlertsResponse,
  Article,
  ArticleSummary,
  Country,
  MapEvent,
  MapLayer,
  MapLocation,
  NewsItem,
  Side,
  Weapon,
} from '../lib/types'

export async function fetchEvents(): Promise<MapEvent[]> {
  return (await api.get<MapEvent[]>('/events')).data
}

export async function fetchLocations(): Promise<MapLocation[]> {
  return (await api.get<MapLocation[]>('/locations')).data
}

export async function fetchLayers(): Promise<MapLayer[]> {
  return (await api.get<MapLayer[]>('/layers')).data
}

// Siren alerts of the last `minutes`
export async function fetchAlerts(minutes: number): Promise<AlertsResponse> {
  return (await api.get<AlertsResponse>('/alerts', { params: { minutes } })).data
}

export async function fetchWeapons(): Promise<Weapon[]> {
  return (await api.get<Weapon[]>('/weapons')).data
}

export async function fetchSides(): Promise<Side[]> {
  return (await api.get<Side[]>('/sides')).data
}

// The latest news. lang: one language or both; country: 'YE' for Yemen only
export async function fetchNews(lang?: 'en' | 'ar', country?: string): Promise<NewsItem[]> {
  return (await api.get<NewsItem[]>('/news', { params: { lang, country } })).data
}

// Published articles, newest first, ARTICLES_PAGE_SIZE per page. country / lang: '' = all.
export const ARTICLES_PAGE_SIZE = 20
export async function fetchArticles(page = 1, country = '', lang = ''): Promise<ArticleSummary[]> {
  return (await api.get<ArticleSummary[]>('/articles', { params: { page, country: country || undefined, lang: lang || undefined } })).data
}

export async function fetchArticle(id: number): Promise<Article> {
  return (await api.get<Article>(`/articles/${id}`)).data
}

// The list never changes while the app is open: loaded once and shared
let countries: Promise<Country[]> | null = null
export function fetchCountries(): Promise<Country[]> {
  if (!countries) {
    countries = api.get<Country[]>('/countries').then((r) => r.data)
    countries.catch(() => (countries = null))
  }
  return countries
}

export const articleImagePath = (id: number) => `/api/articles/images/${id}`
export const iconPath = (id: number) => `/api/icons/${id}`
