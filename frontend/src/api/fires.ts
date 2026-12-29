// Fire hotspots on land seen by satellite (NASA FIRMS), the whole world, last 24 hours.
// Zoomed out, one dot stands for the hotspots around it (n = how many).
import type { FeatureCollection, Point } from 'geojson'
import { api } from './client'

export interface LandFireProps {
  country: string
  n: number // how many hotspots this dot stands for (1 = one hotspot)
  at: string // when the satellite saw it (the latest one, for a group)
  frp?: number // fire power in megawatts (the strongest, for a group)
  sat?: string // e.g. VIIRS_NOAA20_NRT (only for one hotspot)
  conf?: string // 'n' nominal, 'h' high (only for one hotspot)
}

export type LandFires = FeatureCollection<Point, LandFireProps>

// zoom: the map's zoom (whole number). box: west,south,east,north in multiples of 10°, or none for the whole world.
export async function fetchLandFires(zoom: number, box?: [number, number, number, number]): Promise<LandFires> {
  const { data } = await api.get<LandFires>('/fires', { params: { z: zoom, ...(box ? { bbox: box.join(',') } : {}) } })
  return data
}
