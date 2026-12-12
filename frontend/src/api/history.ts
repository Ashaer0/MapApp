// Calls for the history stories. Their pictures use the articles' picture address (articleImageUrl).
import { api } from './client'
import type { HistoryEvent, HistoryInput, HistorySummary } from '../types'

// ---------- Admin ----------

export async function fetchAdminStories(): Promise<HistorySummary[]> {
  const { data } = await api.get<HistorySummary[]>('/history/admin')
  return data
}

// One whole story with its steps, movers and weapons, drafts too (for the edit form)
export async function fetchAdminStory(id: number): Promise<HistoryEvent> {
  const { data } = await api.get<HistoryEvent>(`/history/admin/${id}`)
  return data
}

export async function createStory(input: HistoryInput): Promise<HistoryEvent> {
  const { data } = await api.post<HistoryEvent>('/history', input)
  return data
}

export async function updateStory(id: number, input: HistoryInput): Promise<HistoryEvent> {
  const { data } = await api.put<HistoryEvent>(`/history/${id}`, input)
  return data
}

export async function deleteStory(id: number): Promise<void> {
  await api.delete(`/history/${id}`)
}

// ---------- Visitors ----------

// Published stories (for the gold labels on the map)
export async function fetchStories(): Promise<HistorySummary[]> {
  const { data } = await api.get<HistorySummary[]>('/history')
  return data
}

export async function fetchStory(id: number): Promise<HistoryEvent> {
  const { data } = await api.get<HistoryEvent>(`/history/${id}`)
  return data
}