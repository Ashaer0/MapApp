// Calls for the ORBAT (military units of each side)
import { api } from './client'
import type { OrbatUnit, OrbatUnitInput } from '../types'

// Every unit (public). The tree and the map are both built from this one list.
export async function fetchUnits(): Promise<OrbatUnit[]> {
  const { data } = await api.get<OrbatUnit[]>('/orbat')
  return data
}

export async function createUnit(input: OrbatUnitInput): Promise<OrbatUnit> {
  const { data } = await api.post<OrbatUnit>('/orbat', input)
  return data
}

export async function updateUnit(id: number, input: OrbatUnitInput): Promise<OrbatUnit> {
  const { data } = await api.put<OrbatUnit>(`/orbat/${id}`, input)
  return data
}

export async function setUnitPosition(id: number, lng: number | null, lat: number | null): Promise<OrbatUnit> {
  const { data } = await api.patch<OrbatUnit>(`/orbat/${id}/position`, { lng, lat })
  return data
}

export async function deleteUnit(id: number): Promise<void> {
  await api.delete(`/orbat/${id}`)
}
