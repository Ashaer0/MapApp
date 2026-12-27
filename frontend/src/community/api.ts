// Calls for the map makers community. Their login is separate from the admin's:
// it is kept under "mapper_token" and sent in the X-Mapper-Token header.
import axios from 'axios'
import type { Feature, FeatureCollection } from 'geojson'

export const MAPPER_TOKEN = 'mapper_token'
export const MAPPER_NAME = 'mapper_username'

export const capi = axios.create({ baseURL: `${import.meta.env.VITE_API_URL ?? ''}/api/community` })
capi.interceptors.request.use((config) => {
  const token = localStorage.getItem(MAPPER_TOKEN)
  if (token) config.headers['X-Mapper-Token'] = token
  return config
})

export function loggedInAs(): string | null {
  return localStorage.getItem(MAPPER_TOKEN) ? localStorage.getItem(MAPPER_NAME) : null
}

export function saveLogin(token: string, username: string) {
  localStorage.setItem(MAPPER_TOKEN, token)
  localStorage.setItem(MAPPER_NAME, username)
}

export function logout() {
  localStorage.removeItem(MAPPER_TOKEN)
  localStorage.removeItem(MAPPER_NAME)
}

export function errorText(err: unknown): string {
  if (axios.isAxiosError(err)) return err.response?.data?.error ?? (err.response ? 'Something went wrong' : 'Could not reach the server')
  return 'Something went wrong'
}
export const errorCode = (err: unknown): string | undefined => (axios.isAxiosError(err) ? err.response?.data?.code : undefined)
export const isLoggedOut = (err: unknown) => axios.isAxiosError(err) && err.response?.status === 401

// ---------- Types ----------

export type Visibility = 'draft' | 'unlisted' | 'public'
export type Basemap = 'satellite' | 'streets'

export interface MapSummary {
  id: number
  slug: string
  title: string
  description: string | null
  shape_count: number
  visibility: Visibility
  hidden_by_admin: boolean
  views: number
  published_at: string | null
  updated_at: string
  username: string
  display_name: string | null
  preview: FeatureCollection | null
}

// The community map a copy came from (as it was then: kept even if the original changes or is deleted)
export interface BasedOn {
  slug: string
  title: string
  username: string
  display_name: string | null
  at: string
}

export type SiteLayer = 'frontlines' | 'bases' | 'events'
// Data copied from the site's live map
export interface SiteData {
  countries: string[] // 'UA' … or 'ALL'
  layers: SiteLayer[]
  at: string
}

export interface MapFull extends MapSummary {
  geojson: FeatureCollection
  center_lng: number | null
  center_lat: number | null
  zoom: number | null
  basemap: Basemap
  allow_copy: boolean // the maker lets others copy it
  based_on: BasedOn | null
  site_data: SiteData | null
  copies: number // how many maps were copied from it
}

export interface MapInput {
  title: string
  description: string
  features: Feature[]
  center_lng: number | null
  center_lat: number | null
  zoom: number | null
  basemap: Basemap
  visibility: Visibility
  allow_copy: boolean
  site_data: { countries: string[]; layers: SiteLayer[] } | null // live map data added since the last save (credited on the map)
}

export type Provider = 'google' | 'x'
export type Socials = Partial<Record<SocialSite, string>>
export const SOCIAL_SITES = ['x', 'instagram', 'telegram', 'youtube', 'facebook', 'tiktok', 'website'] as const
export type SocialSite = (typeof SOCIAL_SITES)[number]

export interface Me {
  id: number
  email: string | null // empty for an account made with X
  username: string
  display_name: string | null
  bio: string | null
  socials: Socials
  has_password: boolean
  identities: { provider: Provider; handle: string | null }[]
  created_at: string
}

export interface PublicMapper {
  username: string
  display_name: string | null
  bio: string | null
  socials: Socials
  x_verified: boolean
  created_at: string
}

// ---------- Accounts ----------

type Login = { token: string; username: string }
export const register = (email: string, username: string, password: string) => capi.post('/auth/register', { email, username, password })
export const verifyEmail = async (token: string) => (await capi.post<Login>('/auth/verify', { token })).data
export const resendEmail = (email: string) => capi.post('/auth/resend', { email })
export const login = async (loginName: string, password: string) => (await capi.post<Login>('/auth/login', { login: loginName, password })).data
export const forgotPassword = (email: string) => capi.post('/auth/forgot', { email })
export const resetPassword = async (token: string, password: string) => (await capi.post<Login>('/auth/reset', { token, password })).data
export const fetchMe = async () => (await capi.get<Me>('/me')).data
export const updateMe = async (display_name: string, bio: string, socials: Socials) => (await capi.put<Me>('/me', { display_name, bio, socials })).data

// ---------- Google / X ----------

const API = import.meta.env.VITE_API_URL ?? ''
export const fetchProviders = async () => (await capi.get<Provider[]>('/auth/providers')).data
// Logging in / signing up: a page change to the backend, which sends on to Google / X
export const oauthStartUrl = (p: Provider) => `${API}/api/community/auth/oauth/${p}/start`
// Linking to my account: ask for a short ticket, then go
export const linkProvider = async (p: Provider) => {
  window.location.href = (await capi.post<{ url: string }>(`/me/link/${p}`)).data.url
}
export const unlinkProvider = async (p: Provider) => (await capi.delete<Me>(`/me/identities/${p}`)).data
export const changePassword = async (current: string, password: string) => (await capi.post<{ token: string }>('/me/password', { current, password })).data

// ---------- Maps ----------

export const fetchMyMaps = async () => (await capi.get<MapSummary[]>('/my/maps')).data
export const fetchMyMap = async (id: number) => (await capi.get<MapFull>(`/my/maps/${id}`)).data
export const createMap = async (input: MapInput) => (await capi.post<MapFull>('/my/maps', input)).data
export const updateMap = async (id: number, input: MapInput) => (await capi.put<MapFull>(`/my/maps/${id}`, input)).data
export const deleteMap = (id: number) => capi.delete(`/my/maps/${id}`)

export const fetchGallery = async (q: string, sort: 'new' | 'popular', page: number) =>
  (await capi.get<MapSummary[]>('/maps', { params: { q: q || undefined, sort, page } })).data
export const fetchSharedMap = async (slug: string) => (await capi.get<MapFull>(`/maps/${slug}`)).data
// Copy a shared map into "My maps" (a new draft that credits the original)
export const copyMap = async (slug: string) => (await capi.post<MapFull>(`/maps/${slug}/copy`)).data
export const fetchProfile = async (username: string) => (await capi.get<{ mapper: PublicMapper; maps: MapSummary[] }>(`/mappers/${username}`)).data

// The link to share a map. It goes through the backend's /s/ page, which gives X, Facebook, Telegram, WhatsApp…
// the map's title and picture, then sends people on to /m/<slug>. VITE_SHARE_URL can point it elsewhere
// (e.g. https://w3map.net if that site sends /s/* to the backend).
const SHARE = (import.meta.env.VITE_SHARE_URL as string | undefined) || API || window.location.origin
export const mapLink = (slug: string) => `${SHARE.replace(/\/+$/, '')}/s/${slug}`
