import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import { parseCoordinates } from '../map/gis'
import { MAPTILER_KEY } from '../map/config'

// Map tools for admins (like QGIS's View menu): go to coordinates, bookmarks, a street map over the satellite,
// and the map as a picture (save or print). Folded until opened, so it stays out of the way.

interface Bookmark {
  name: string
  lng: number
  lat: number
  zoom: number
}

const BOOKMARKS_KEY = 'map_bookmarks'
const STREETS_SOURCE = 'admin-streets'
const STREETS_LAYER = 'admin-streets'

function readBookmarks(): Bookmark[] {
  try {
    const list = JSON.parse(localStorage.getItem(BOOKMARKS_KEY) ?? '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

export default function MapTools({ map }: { map: maplibregl.Map }) {
  const [open, setOpen] = useState(false)
  const [coords, setCoords] = useState('')
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(readBookmarks)
  const [streets, setStreets] = useState(false)
  const [error, setError] = useState('')
  const markerRef = useRef<maplibregl.Marker | null>(null)
  const [hasPin, setHasPin] = useState(false)

  useEffect(() => localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarks)), [bookmarks])
  useEffect(
    () => () => {
      markerRef.current?.remove()
    },
    [],
  )

  // ---------- Go to coordinates ----------

  function goTo(e: React.FormEvent) {
    e.preventDefault()
    const p = parseCoordinates(coords)
    if (!p) {
      setError('Write "lat, lng" (e.g. 15.35, 44.2) or 15°21\'N 44°12\'E')
      return
    }
    setError('')
    markerRef.current?.remove()
    markerRef.current = new maplibregl.Marker({ color: '#ffd400' }).setLngLat(p).addTo(map)
    setHasPin(true)
    map.flyTo({ center: p, zoom: Math.max(map.getZoom(), 12) })
  }

  // ---------- Bookmarks (kept in this browser) ----------

  function addBookmark() {
    const name = window.prompt('Name of this view', `View ${bookmarks.length + 1}`)
    if (!name) return
    const c = map.getCenter()
    setBookmarks([...bookmarks, { name, lng: c.lng, lat: c.lat, zoom: map.getZoom() }])
  }

  // ---------- A street map over the satellite ----------

  function toggleStreets(on: boolean) {
    setStreets(on)
    if (on && !map.getSource(STREETS_SOURCE)) {
      map.addSource(STREETS_SOURCE, {
        type: 'raster',
        tiles: [`https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key=${MAPTILER_KEY}`],
        tileSize: 256,
        attribution: '© MapTiler © OpenStreetMap contributors',
      })
      // Right above the satellite picture (the style's raster layers), under the roads, labels and all our layers
      const layers = map.getStyle().layers
      const lastRaster = layers.map((l) => l.type).lastIndexOf('raster')
      map.addLayer({ id: STREETS_LAYER, type: 'raster', source: STREETS_SOURCE }, layers[lastRaster + 1]?.id)
    }
    if (map.getLayer(STREETS_LAYER)) map.setLayoutProperty(STREETS_LAYER, 'visibility', on ? 'visible' : 'none')
  }

  // ---------- The map as a picture ----------

  // The canvas is only readable right after it is drawn: draw once more and read it then
  function mapPicture(): Promise<string> {
    return new Promise((resolve) => {
      map.once('render', () => resolve(map.getCanvas().toDataURL('image/png')))
      map.triggerRepaint()
    })
  }

  async function savePicture() {
    const url = await mapPicture()
    const a = document.createElement('a')
    a.href = url
    a.download = `map-${new Date().toISOString().slice(0, 10)}.png`
    a.click()
  }

  // A page with the picture, a title and the date; the browser's print window can also save it as PDF
  async function print() {
    const url = await mapPicture()
    const title = window.prompt('Title on the printed map', 'w3map') ?? ''
    const win = window.open('', '_blank')
    if (!win) return setError('The browser blocked the print window: allow pop-ups for this site')
    const doc = win.document
    doc.title = title || 'Map'
    const style = doc.createElement('style')
    style.textContent = 'body{margin:16px;font-family:sans-serif}h1{font-size:20px;margin:0 0 4px}p{margin:0 0 10px;color:#555;font-size:12px}img{width:100%;border:1px solid #ccc}'
    const h1 = doc.createElement('h1')
    h1.textContent = title
    const p = doc.createElement('p')
    p.textContent = `${new Date().toLocaleString('en-GB')} · w3map.net · © MapTiler © OpenStreetMap contributors`
    const img = doc.createElement('img')
    img.onload = () => win.print()
    img.src = url
    doc.body.append(h1, p, img)
  }

  return (
    <div className="map-panel editor map-tools">
      <button type="button" className="editor-title map-tools-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>Map tools</span>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>

      {open && (
        <>
          <form className="editor-section" onSubmit={goTo}>
            <label>
              Go to coordinates
              <input value={coords} onChange={(e) => setCoords(e.target.value)} placeholder="15.3547, 44.2066" dir="ltr" />
            </label>
            <div className="editor-actions">
              <button className="btn btn-small" type="submit">
                Go
              </button>
              {hasPin && (
                <button
                  className="btn btn-small btn-ghost"
                  type="button"
                  onClick={() => {
                    markerRef.current?.remove()
                    markerRef.current = null
                    setHasPin(false)
                    setCoords('')
                  }}
                >
                  Remove pin
                </button>
              )}
            </div>
          </form>

          <div className="editor-section">
            <div className="editor-field-name">Bookmarks</div>
            {bookmarks.length === 0 && <p className="editor-note">Save the views you open often.</p>}
            {bookmarks.map((b, i) => (
              <div key={i} className="editor-layer">
                <button className="link-button editor-layer-name" onClick={() => map.flyTo({ center: [b.lng, b.lat], zoom: b.zoom })}>
                  <bdi>{b.name}</bdi>
                </button>
                <button className="btn btn-small btn-ghost" title="Delete" onClick={() => setBookmarks(bookmarks.filter((_, j) => j !== i))}>
                  ×
                </button>
              </div>
            ))}
            <button className="btn btn-small btn-ghost" onClick={addBookmark}>
              + Save this view
            </button>
          </div>

          <div className="editor-section">
            <label className="editor-check">
              <input type="checkbox" checked={streets} onChange={(e) => toggleStreets(e.target.checked)} />
              Street map instead of satellite
            </label>
            <div className="editor-actions">
              <button className="btn btn-small btn-ghost" onClick={savePicture}>
                Save as image
              </button>
              <button className="btn btn-small btn-ghost" onClick={print}>
                Print / PDF
              </button>
            </div>
          </div>

          {error && <p className="error">{error}</p>}
        </>
      )}
    </div>
  )
}
