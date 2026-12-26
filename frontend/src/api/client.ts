import axios from 'axios'

export const TOKEN_KEY = 'admin_token'
export const ROLE_KEY = 'admin_role' // the logged-in user's role: admin, editor or writer

export type Role = 'admin' | 'editor' | 'writer'
const ROLES: Role[] = ['writer', 'editor', 'admin'] // from the fewest rights to the most

// The logged-in user's role (null = not logged in).
// A login from before roles existed has no role saved: it was an admin.
export function currentRole(): Role | null {
  if (!localStorage.getItem(TOKEN_KEY)) return null
  const role = localStorage.getItem(ROLE_KEY) as Role | null
  return role && ROLES.includes(role) ? role : 'admin'
}

// True if this role has at least the rights of `min`
export function hasRole(role: Role | null, min: Role): boolean {
  return role !== null && ROLES.indexOf(role) >= ROLES.indexOf(min)
}

// The map editor is for editors and admins (writers only write articles and news)
export function canEditMap(): boolean {
  return hasRole(currentRole(), 'editor')
}

// One Axios instance for the whole app. Every call goes to /api/...
// On your computer VITE_API_URL is empty → "/api" (Vite's proxy sends it to localhost:4000).
// Online it's the backend's address, e.g. https://conflict-map-api.onrender.com → https://…onrender.com/api
export const api = axios.create({
  baseURL: `${import.meta.env.VITE_API_URL ?? ''}/api`,
})

// Before every request: if the admin is logged in, attach the token
api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY)
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// Turns any error into a message we can show, e.g. "title is required"
export function getErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) return err.response?.data?.error ?? err.message
  return 'Something went wrong'
}

// True when the backend answered 401 (not logged in, or the login expired)
export function isUnauthorized(err: unknown): boolean {
  return axios.isAxiosError(err) && err.response?.status === 401
}