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

export interface MapFull extends MapSummary {
  geojson: FeatureCollection
  center_lng: number | null
  center_lat: number | null
  zoom: number | null
  basemap: Basemap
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
}

export interface Me {
  id: number
  email: string
  username: string
  display_name: string | null
  bio: string | null
  created_at: string
}

export interface PublicMapper {
  username: string
  display_name: string | null
  bio: string | null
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
export const updateMe = async (display_name: string, bio: string) => (await capi.put<Me>('/me', { display_name, bio })).data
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
export const fetchProfile = async (username: string) => (await capi.get<{ mapper: PublicMapper; maps: MapSummary[] }>(`/mappers/${username}`)).data

// The link to share a map
export const mapLink = (slug: string) => `${window.location.origin}/m/${slug}`
