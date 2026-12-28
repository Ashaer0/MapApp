// Copies data from the site's live map (frontlines, bases, events) into shapes a map maker can change.
// Each shape remembers its layer ("Frontlines: Russian forces", "Bases", "Events") so the editor can delete a whole layer.
import type { Feature } from 'geojson'
import { fetchLayers } from '../api/layers'
import { fetchLocations } from '../api/locations'
import { fetchEvents } from '../api/events'
import type { SiteLayer } from './api'

export const SITE_LAYER_LABELS: Record<SiteLayer, string> = {
  frontlines: 'Frontlines',
  bases: 'Bases and military sites',
  events: 'Events (on the map now)',
}

// Clashes are "fighting", everything else (strikes, drones, missiles…) an explosion
const eventIcon = (icon: string, type: string) => (/clash|fight|battle|combat|اشتباك/i.test(`${icon} ${type}`) ? 'fighting' : 'explosion')

export async function liveMapShapes(country: string, layers: SiteLayer[]): Promise<Feature[]> {
  const inCountry = (code: string | null) => country === 'ALL' || code === country
  const out: Feature[] = []

  if (layers.includes('frontlines')) {
    for (const layer of (await fetchLayers()).filter((l) => inCountry(l.country_code))) {
      for (const f of layer.geojson.features) {
        const p = (f.properties ?? {}) as Record<string, unknown>
        const isArea = f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon'
        out.push({
          type: 'Feature',
          geometry: f.geometry,
          properties: {
            ...p,
            // The side's colour when the shape has none of its own
            ...(isArea ? { fill: p.fill ?? layer.side_color, stroke: p.stroke ?? layer.side_color, 'fill-opacity': p['fill-opacity'] ?? 0.35 } : { stroke: p.stroke ?? layer.side_color }),
            name: p.name ?? layer.name,
            layer: layer.side_name ? `Frontlines: ${layer.side_name}` : `Frontlines: ${layer.name}`,
          },
        })
      }
    }
  }

  if (layers.includes('bases')) {
    for (const l of (await fetchLocations()).filter((x) => inCountry(x.country_code))) {
      out.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [l.lng, l.lat] },
        properties: { icon: 'base', name: l.name, description: [l.type_name, l.description].filter(Boolean).join(' · ') || null, layer: 'Bases' },
      })
    }
  }

  if (layers.includes('events')) {
    for (const e of (await fetchEvents()).filter((x) => inCountry(x.country_code) && x.icon !== 'fire')) {
      const when = new Date(e.occurred_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
      out.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [e.lng, e.lat] },
        properties: { icon: eventIcon(e.icon, e.type_name), name: e.title, description: [`${e.type_name}, ${when}`, e.description].filter(Boolean).join('. '), layer: 'Events' },
      })
    }
  }
  return out
}
