import { useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import type { Feature, FeatureCollection } from 'geojson'
import { setupShapeLayers, showShapes } from '../map/shapesLayer'
import { copyMap, errorText, fetchSharedMap, loggedInAs, type MapFull } from './api'
import Credit from './Credit'
import Header from './Header'
import { fetchCountries } from '../api/countries'
import type { Country } from '../types/countries'
import { ShareButtons } from './Social'
import { navigate, onLink } from './router'
import { fitToShapes, styleFor } from './mapStyles'

maplibregl.setWorkerUrl(workerUrl)

const NO_LAYER = 'Shapes' // shapes drawn without a layer
const layerOf = (f: Feature) => (f.properties?.layer as string | undefined) || NO_LAYER
const dateOf = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

// The map's layers for the panel: name, count, a colour (or the marker) to recognise it
function layersOf(features: Feature[]) {
  const out = new Map<string, { name: string; count: number; color: string | null; icon: string | null }>()
  for (const f of features) {
    const name = layerOf(f)
    const p = f.properties ?? {}
    const cur = out.get(name) ?? { name, count: 0, color: null, icon: null }
    cur.count++
    cur.color ??= (p.fill as string | null) ?? (p.stroke as string | null) ?? null
    if (f.geometry.type === 'Point') cur.icon ??= (p.icon as string | null) ?? 'explosion'
    out.set(name, cur)
  }
  return [...out.values()]
}

// A shared map, opened from its link: /m/k3Xp9QaZ2m. Laid out like the main page: the top bar, a side panel, the map.
export default function ViewerPage({ slug }: { slug: string }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const readyRef = useRef(false)
  const [data, setData] = useState<MapFull | null>(null)
  const [error, setError] = useState('')
  const [panelOpen, setPanelOpen] = useState(true)
  const [sheetUp, setSheetUp] = useState(false) // phones: the panel pulled up
  const [hidden, setHidden] = useState<string[]>([]) // layers switched off
  const [copying, setCopying] = useState(false)
  const [copyError, setCopyError] = useState('')
  const [countries, setCountries] = useState<Country[]>([]) // for the credit's country names
  const [, refresh] = useState(0) // the header changes after logging out

  useEffect(() => {
    fetchCountries()
      .then(setCountries)
      .catch(() => {})
  }, [])

  useEffect(() => {
    fetchSharedMap(slug)
      .then((m) => {
        setData(m)
        document.title = `${m.title} — by ${m.display_name || m.username}`
      })
      .catch((err) => setError(errorText(err)))
  }, [slug])

  const layers = useMemo(() => (data ? layersOf(data.geojson.features) : []), [data])

  // The shapes on the map, without the layers switched off
  function draw(map: maplibregl.Map, m: MapFull, off: string[]) {
    const features = off.length ? m.geojson.features.filter((f) => !off.includes(layerOf(f))) : m.geojson.features
    showShapes(map, [{ id: m.id, name: m.title, side_id: 0, side_name: '', side_color: '', country_code: '', snapshot_date: m.display_name || m.username, geojson: { type: 'FeatureCollection', features } as FeatureCollection }])
  }

  // The map, once the data is in
  useEffect(() => {
    if (!data || !boxRef.current) return
    const hasView = data.center_lng !== null && data.center_lat !== null && data.zoom !== null
    const map = new maplibregl.Map({
      container: boxRef.current,
      style: styleFor(data.basemap),
      center: hasView ? [data.center_lng!, data.center_lat!] : [35, 32],
      zoom: hasView ? data.zoom! : 3,
      attributionControl: { compact: true },
    })
    map.addControl(new maplibregl.NavigationControl(), 'top-right')
    map.addControl(new maplibregl.FullscreenControl(), 'top-right')
    mapRef.current = map
    map.on('load', async () => {
      await setupShapeLayers(map)
      readyRef.current = true
      draw(map, data, [])
      if (!hasView) fitToShapes(map, data.geojson)
    })
    return () => {
      readyRef.current = false
      mapRef.current = null
      map.remove()
    }
  }, [data])

  // The panel opens or closes: the map takes the free space
  useEffect(() => {
    mapRef.current?.resize()
  }, [panelOpen])

  function toggleLayer(name: string) {
    const next = hidden.includes(name) ? hidden.filter((n) => n !== name) : [...hidden, name]
    setHidden(next)
    if (mapRef.current && readyRef.current && data) draw(mapRef.current, data, next)
  }

  // Copy and edit (اقتباس): a new draft in "My maps" that credits this map. Logged out: log in first, then come back here.
  async function copy() {
    if (!data) return
    if (!loggedInAs()) {
      navigate(`/community/login?next=${encodeURIComponent(`/m/${data.slug}`)}`)
      return
    }
    setCopying(true)
    setCopyError('')
    try {
      const mine = await copyMap(data.slug)
      navigate(`/community/studio/${mine.id}`)
    } catch (err) {
      setCopyError(errorText(err))
      setCopying(false)
    }
  }

  if (error)
    return (
      <div className="cm-app">
        <Header onChange={() => refresh((n) => n + 1)} />
        <main className="cm-auth">
          <div className="cm-card">
            <h1>Map not found</h1>
            <p className="cm-muted">{error}</p>
            <a className="cm-btn cm-btn-primary" href="/community" onClick={onLink}>
              See other maps
            </a>
          </div>
        </main>
      </div>
    )

  const maker = data ? data.display_name || data.username : ''
  const own = data ? data.username === loggedInAs() : false
  const canCopy = data ? data.allow_copy || own : false
  const copyButton = data && (
    <button type="button" className="cm-btn cm-btn-primary vw-copy" onClick={copy} disabled={copying || !canCopy} title={canCopy ? 'Get your own copy of this map to change. The original is credited on it.' : undefined}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="8" y="8" width="12" height="12" rx="2" />
        <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
      </svg>
      {copying ? 'Copying…' : 'Copy and edit'}
    </button>
  )

  return (
    <div className={panelOpen ? 'cm-viewer vw' : 'cm-viewer vw vw-folded'}>
      <Header onChange={() => refresh((n) => n + 1)} />
      <div className="vw-main">
        <aside className={sheetUp ? 'vw-panel up' : 'vw-panel'} aria-label="About this map">
          <button type="button" className="side-handle" aria-label={sheetUp ? 'Lower the panel' : 'Pull up the panel'} onClick={() => setSheetUp((u) => !u)}>
            <span />
          </button>
          {!data ? (
            <p className="cm-muted vw-loading">Loading…</p>
          ) : (
            <>
              <div className="vw-head">
                <div className="vw-head-row">
                  <span className="vw-kicker">Community map</span>
                  <button type="button" className="side-fold" onClick={() => setPanelOpen(false)} title="Hide panel" aria-label="Hide panel">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <rect x="3" y="4" width="18" height="16" rx="2" />
                      <path d="M9 4v16M15 10l-2 2 2 2" />
                    </svg>
                  </button>
                </div>
                <h1 dir="auto">{data.title}</h1>
                <a className="vw-maker" href={`/u/${data.username}`} onClick={onLink}>
                  <span className="vw-avatar" aria-hidden="true">
                    {maker.slice(0, 1).toUpperCase()}
                  </span>
                  <span>
                    <strong>{maker}</strong>
                    <span className="cm-muted">@{data.username}</span>
                  </span>
                </a>
                {/* Phones, lowered: the main action stays in reach */}
                <div className="vw-sheet-actions">{copyButton}</div>
              </div>

              <div className="vw-body">
                <dl className="vw-stats">
                  <div>
                    <dt>Views</dt>
                    <dd>{data.views.toLocaleString('en')}</dd>
                  </div>
                  <div>
                    <dt>Copies</dt>
                    <dd>{data.copies}</dd>
                  </div>
                  <div>
                    <dt>Shapes</dt>
                    <dd>{data.shape_count}</dd>
                  </div>
                </dl>
                {data.published_at && <p className="cm-muted vw-date">Shared {dateOf(data.published_at)}{data.updated_at !== data.published_at && ` · updated ${dateOf(data.updated_at)}`}</p>}

                {data.description && (
                  <p className="cm-viewer-desc" dir="auto">
                    {data.description}
                  </p>
                )}

                <Credit basedOn={data.based_on} siteData={data.site_data} countryName={(c) => countries.find((x) => x.code === c)?.name_en ?? c} />

                <div className="vw-actions">
                  {copyButton}
                  {!canCopy && <p className="cm-hint">The maker does not allow copies.</p>}
                  {copyError && <p className="cm-error">{copyError}</p>}
                </div>

                {layers.length > 1 && (
                  <section>
                    <h2 className="cm-section-title">On the map</h2>
                    <ul className="vw-layers">
                      {layers.map((l) => (
                        <li key={l.name}>
                          <label>
                            <input type="checkbox" checked={!hidden.includes(l.name)} onChange={() => toggleLayer(l.name)} />
                            <span className={l.icon && !l.color ? `vw-swatch vw-swatch-${l.icon}` : 'vw-swatch'} style={l.color ? { background: l.color } : undefined} aria-hidden="true" />
                            <span className="vw-layer-name" dir="auto">
                              {l.name}
                            </span>
                            <span className="ed-layer-count">{l.count}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                <section>
                  <h2 className="cm-section-title">Share</h2>
                  <ShareButtons slug={data.slug} title={data.title} />
                </section>

                <a className="vw-own" href={loggedInAs() ? '/community/studio/new' : '/community/register'} onClick={onLink}>
                  <strong>Make your own map</strong>
                  <span className="cm-muted">Draw frontlines, battles and history, and share them with a link.</span>
                </a>
              </div>
            </>
          )}
        </aside>

        <div className="vw-map-area">
          <div ref={boxRef} className="cm-viewer-map" />
          {!panelOpen && (
            <button type="button" className="side-unfold" onClick={() => setPanelOpen(true)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <path d="M9 4v16M13 10l2 2-2 2" />
              </svg>
              Show panel
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
