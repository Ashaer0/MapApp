// Asking for a spot on the map from a form: the form calls pickLocation(), the map screen answers.
import { router } from 'expo-router'

let pending: ((point: [number, number] | null) => void) | null = null

export function pickLocation(start?: [number, number] | null): Promise<[number, number] | null> {
  pending?.(null) // an older request that was never answered
  return new Promise((resolve) => {
    pending = resolve
    router.push({ pathname: '/admin/pick-location', params: start ? { lng: String(start[0]), lat: String(start[1]) } : {} })
  })
}

export function answerPick(point: [number, number] | null) {
  pending?.(point)
  pending = null
}
