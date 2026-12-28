import type { FeatureCollection, Position } from 'geojson'

// A little drawing of a map's shapes for its card (no map tiles: just the shapes, fitted in the box)
export default function Preview({ data }: { data: FeatureCollection | null }) {
  const features = data?.features ?? []
  const all: Position[] = []
  for (const f of features) {
    const g = f.geometry
    if (g.type === 'Point') all.push(g.coordinates)
    else if (g.type === 'LineString') all.push(...g.coordinates)
    else if (g.type === 'Polygon') all.push(...g.coordinates[0])
  }
  if (all.length === 0) return <div className="cm-preview empty">No shapes yet</div>

  // Longitude is squeezed by cos(latitude), so shapes keep their real proportions
  const midLat = (Math.min(...all.map((p) => p[1])) + Math.max(...all.map((p) => p[1]))) / 2
  const k = Math.cos((midLat * Math.PI) / 180)
  const xs = all.map((p) => p[0] * k)
  const ys = all.map((p) => -p[1])
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const size = Math.max(maxX - minX, maxY - minY, 0.01)
  const pad = size * 0.08
  const box = `${minX - pad} ${minY - pad} ${maxX - minX + 2 * pad || size} ${maxY - minY + 2 * pad || size}`
  const pt = (p: Position) => `${p[0] * k},${-p[1]}`
  const w = size / 120 // a line width that looks the same whatever the map's size

  return (
    <svg className="cm-preview" viewBox={box} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {features.map((f, i) => {
        const p = f.properties ?? {}
        const g = f.geometry
        const color = p.stroke ?? p.fill ?? '#e5484d'
        if (g.type === 'Polygon')
          return <polygon key={i} points={g.coordinates[0].map(pt).join(' ')} fill={p.fill ?? color} fillOpacity={p['fill-opacity'] ?? 0.35} stroke={color} strokeWidth={w} />
        if (g.type === 'LineString')
          return <polyline key={i} points={g.coordinates.map(pt).join(' ')} fill="none" stroke={color} strokeWidth={w * 2} strokeLinecap="round" />
        if (g.type === 'Point') return <circle key={i} cx={g.coordinates[0] * k} cy={-g.coordinates[1]} r={w * 3} fill={p.icon === 'text' ? '#fff' : '#ff8a00'} stroke="#000" strokeWidth={w / 2} />
        return null
      })}
    </svg>
  )
}
