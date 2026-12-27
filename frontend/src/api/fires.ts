// Fires on land seen by satellite (NASA FIRMS), saved by the backend every 30 minutes
import type { FeatureCollection, Point } from 'geojson'
import { api } from './client'

export interface LandFireProps {
  country: string
  at: string // when the satellite saw it (ISO)
  sat: string // e.g. VIIRS_NOAA20_NRT
  frp: number | null // fire power in megawatts
  conf: string // 'n' nominal, 'h' high
}

export type LandFires = FeatureCollection<Point, LandFireProps>

export async function fetchLandFires(hours = 48): Promise<LandFires> {
  const { data } = await api.get<LandFires>('/fires', { params: { hours } })
  return data
}
