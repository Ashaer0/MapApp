// Calls for the team's accounts (Users tab: admins only) and "My account" (everyone)
import { api, type Role } from './client'

export interface User {
  id: number
  username: string
  display_name: string | null
  role: Role
  disabled: boolean
  created_at: string
  last_login_at: string | null
}

export interface Me {
  id: number
  username: string
  role: Role
}

export async function fetchMe(): Promise<Me> {
  const { data } = await api.get<Me>('/auth/me')
  return data
}

// Returns a new token: the old one stops working when the password changes
export async function changeMyPassword(current: string, password: string): Promise<string> {
  const { data } = await api.post<{ token: string }>('/auth/password', { current, password })
  return data.token
}

export async function fetchUsers(): Promise<User[]> {
  const { data } = await api.get<User[]>('/users')
  return data
}

export async function createUser(input: { username: string; password: string; role: Role; display_name: string }): Promise<User> {
  const { data } = await api.post<User>('/users', input)
  return data
}

export async function updateUser(id: number, input: { role: Role; display_name: string; disabled: boolean }): Promise<User> {
  const { data } = await api.put<User>(`/users/${id}`, input)
  return data
}

export async function resetUserPassword(id: number, password: string): Promise<void> {
  await api.post(`/users/${id}/password`, { password })
}

export async function endUserSessions(id: number): Promise<void> {
  await api.post(`/users/${id}/logout`)
}

export async function deleteUser(id: number): Promise<void> {
  await api.delete(`/users/${id}`)
}
