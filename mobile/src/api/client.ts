import axios from 'axios'
import * as SecureStore from 'expo-secure-store'

// The backend's address, set in mobile/.env (EXPO_PUBLIC_API_URL), e.g. https://conflict-map-api.onrender.com
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '')

export const api = axios.create({ baseURL: `${API_URL}/api`, timeout: 30_000 })

// ---------- The admin's login ----------
// Kept in the phone's secure storage (Keychain / Keystore), and in memory for the requests.

const TOKEN_KEY = 'admin_token'
let token: string | null = null
const listeners = new Set<(token: string | null) => void>()

export async function loadToken(): Promise<string | null> {
  token = await SecureStore.getItemAsync(TOKEN_KEY).catch(() => null)
  listeners.forEach((l) => l(token))
  return token
}

export async function setToken(next: string | null) {
  token = next
  if (next) await SecureStore.setItemAsync(TOKEN_KEY, next)
  else await SecureStore.deleteItemAsync(TOKEN_KEY)
  listeners.forEach((l) => l(token))
}

export const getToken = () => token

export function onTokenChange(listener: (token: string | null) => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// Before every request: if the admin is logged in, attach the token
api.interceptors.request.use((config) => {
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// A 401 means the login expired: forget it, so the admin screens send them back to the login screen
api.interceptors.response.use(undefined, (err) => {
  if (axios.isAxiosError(err) && err.response?.status === 401 && token) setToken(null)
  return Promise.reject(err)
})

// Turns any error into a message we can show, e.g. "title is required"
export function getErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    if (!err.response) return 'No connection to the server. Check your internet and try again.'
    return err.response.data?.error ?? err.message
  }
  return err instanceof Error ? err.message : 'Something went wrong'
}

export function isUnauthorized(err: unknown): boolean {
  return axios.isAxiosError(err) && err.response?.status === 401
}

export function isNotFound(err: unknown): boolean {
  return axios.isAxiosError(err) && (err.response?.status === 404 || err.response?.status === 400)
}

// A path from the backend ("/api/articles/images/5") → a full address the phone can load
export function absoluteUrl(path: string): string {
  return path.startsWith('/') ? `${API_URL}${path}` : path
}

// A picked file as FormData wants it in React Native: { uri, name, type }
export function fileField(file: { uri: string; name: string; mimeType?: string }) {
  return { uri: file.uri, name: file.name, type: file.mimeType ?? 'application/octet-stream' } as unknown as Blob
}
