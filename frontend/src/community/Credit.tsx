import type { BasedOn, SiteData } from './api'
import { onLink } from './router'
import { SITE_LAYER_LABELS } from './fromLiveMap'

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

// The credit of a copied map (حفظ الحقوق): the community map it came from and / or the live map's data.
// Set by the server when the map is copied: the maker cannot remove it.
export default function Credit({ basedOn, siteData, countryName }: { basedOn: BasedOn | null; siteData: SiteData | null; countryName?: (code: string) => string }) {
  if (!basedOn && !siteData) return null
  const countries = siteData?.countries.map((c) => (c === 'ALL' ? 'the whole map' : (countryName?.(c) ?? c))).join(', ')
  return (
    <div className="cm-credit">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M8 7h8M8 11h8M8 15h5" />
        <rect x="4" y="3" width="16" height="18" rx="2" />
      </svg>
      <div>
        {basedOn && (
          <p>
            Based on{' '}
            <a href={`/m/${basedOn.slug}`} onClick={onLink} dir="auto">
              {basedOn.title}
            </a>{' '}
            by{' '}
            <a href={`/u/${basedOn.username}`} onClick={onLink}>
              {basedOn.display_name || basedOn.username}
            </a>
            <span className="cm-muted"> · copied {day(basedOn.at)}</span>
          </p>
        )}
        {siteData && (
          <p>
            Data from the{' '}
            <a href="/" target="_blank" rel="noopener">
              W3Map live map
            </a>
            : {siteData.layers.map((l) => SITE_LAYER_LABELS[l].replace(/ \(.*\)/, '').toLowerCase()).join(', ')} ({countries})
            <span className="cm-muted"> · {day(siteData.at)}</span>
          </p>
        )}
      </div>
    </div>
  )
}
