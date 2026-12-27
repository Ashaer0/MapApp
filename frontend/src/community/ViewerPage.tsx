import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import type { FeatureCollection } from 'geojson'
import { setupShapeLayers, showShapes } from '../map/shapesLayer'
import { copyMap, errorText, fetchSharedMap, loggedInAs, type MapFull } from './api'
import Credit from './Credit'
import { fetchCountries } from '../api/countries'
import type { Country } from '../types/countries'
import { ShareButtons } from './Social'
import { navigate, onLink } from './router'
import { fitToShapes, styleFor } from './mapStyles'

maplibregl.setWorkerUrl(workerUrl)

// A shared map, opened from its link: /m/k3Xp9QaZ2m
export default function ViewerPage({ slug }: { slug: string }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [data, setData] = useState<MapFull | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(() => window.innerWidth > 600)
  const [copying, setCopying] = useState(false)
  const [countries, setCountries] = useState<Country[]>([]) // for the credit's country names
  useEffect(() => {
    fetchCountries()
      .then(setCountries)
      .catch(() => {})
  }, [])
  const [copyError, setCopyError] = useState('')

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

  useEffect(() => {
    fetchSharedMap(slug)
      .then((m) => {
        setData(m)
        document.title = `${m.title} — by ${m.display_name || m.username}`
      })
      .catch((err) => setError(errorText(err)))
  }, [slug])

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
    map.on('load', async () => {
      await setupShapeLayers(map)
      showShapes(map, [{ id: data.id, name: data.title, side_id: 0, side_name: '', side_color: '', country_code: '', snapshot_date: data.display_name || data.username, geojson: data.geojson as FeatureCollection }])
      if (!hasView) fitToShapes(map, data.geojson)
    })
    return () => map.remove()
  }, [data])

  if (error)
    return (
      <main className="cm-auth">
        <div className="cm-card">
          <h1>Map not found</h1>
          <p className="cm-muted">{error}</p>
          <a className="cm-btn cm-btn-primary" href="/community" onClick={onLink}>
            See other maps
          </a>
        </div>
      </main>
    )

  return (
    <div className="cm-viewer">
      <div ref={boxRef} className="cm-viewer-map" />
      {data && (
        <aside className={open ? 'cm-viewer-card' : 'cm-viewer-card folded'}>
          <div className="cm-viewer-top">
            <a className="cm-brand cm-small" href="/community" onClick={onLink}>
              <span className="cm-logo" aria-hidden="true">◆</span> Map makers
            </a>
            <button type="button" className="cm-link-btn" onClick={() => setOpen(!open)} aria-expanded={open}>
              {open ? 'Hide' : 'Info'}
            </button>
          </div>
          {open && (
            <>
              <h1 dir="auto">{data.title}</h1>
              <p className="cm-muted cm-small">
                by{' '}
                <a href={`/u/${data.username}`} onClick={onLink}>
                  {data.display_name || data.username}
                </a>{' '}
                · {data.views} views
                {data.copies > 0 && ` · copied ${data.copies} ${data.copies === 1 ? 'time' : 'times'}`}
                {data.published_at && ` · ${new Date(data.published_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`}
              </p>
              {data.description && (
                <p className="cm-viewer-desc" dir="auto">
                  {data.description}
                </p>
              )}
              <Credit basedOn={data.based_on} siteData={data.site_data} countryName={(c) => countries.find((x) => x.code === c)?.name_en ?? c} />
              <ShareButtons slug={data.slug} title={data.title} />
              <div className="cm-card-actions">
                {data.allow_copy || data.username === loggedInAs() ? (
                  <button type="button" className="cm-btn cm-btn-small cm-btn-primary" onClick={copy} disabled={copying} title="Get your own copy of this map to change. The original is credited on it.">
                    {copying ? 'Copying…' : 'Copy and edit'}
                  </button>
                ) : (
                  <span className="cm-muted cm-small">The maker does not allow copies.</span>
                )}
                <a className="cm-btn cm-btn-small" href={loggedInAs() ? '/community/studio/new' : '/community/register'} onClick={onLink}>
                  Make your own map
                </a>
              </div>
              {copyError && <p className="cm-error">{copyError}</p>}
            </>
          )}
        </aside>
      )}
    </div>
  )
}
