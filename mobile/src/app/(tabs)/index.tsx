// The Map tab: everything the website's map page shows, laid out for a phone.
// Country chips at the top, round buttons on the side (layers, weapons, air defence, grouping),
// and a card at the bottom for whatever was tapped.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { FeatureCollection } from 'geojson'
import ConflictMap, { MAPTILER_KEY, START_CENTER, START_ZOOM, type ConflictMapHandle, type MapHit } from '../../map/ConflictMap'
import { DefenceSheet, InfoCard, LegendSheet, WeaponsSheet } from '../../components/MapSheets'
import { useMapData } from '../../lib/data'
import { useLang } from '../../lib/i18n'
import { useCountryName } from '../../lib/useCountries'
import { colors, radius, space } from '../../lib/theme'
import { dateLong, dateTime } from '../../lib/format'
import {
  ALERTS_COUNTRY,
  ALL,
  ALL_VISIBLE,
  countryBox,
  findCountries,
  inCountry,
  keepShape,
  sidesInCountry,
  visibleAlertTypes,
  type Category,
  type Visible,
} from '../../lib/filters'
import {
  areaBounds,
  computeCoverage,
  computeReach,
  DEFENCE_TYPES,
  defenceColor,
  DEFAULT_RANGE_COLOR,
  placedFeatures,
  rangeBounds,
  reachFeatures,
  type PlacedWeapon,
} from '../../lib/geo'
import type { Weapon } from '../../lib/types'

type Panel = 'legend' | 'weapons' | 'defence' | null
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }

export default function MapScreen() {
  const insets = useSafeAreaInsets()
  const { t, lang, rtl } = useLang()
  const countryName = useCountryName(lang)
  const { locations, events, layers, weapons, alerts, failed, focus } = useMapData()
  const mapRef = useRef<ConflictMapHandle>(null)

  const [country, setCountry] = useState(ALL)
  const [shown, setShown] = useState<Visible>(ALL_VISIBLE)
  const [hiddenSides, setHiddenSides] = useState<number[]>([])
  const [hiddenLayers, setHiddenLayers] = useState<string[]>([])
  const [cluster, setCluster] = useState(false)
  const [panel, setPanel] = useState<Panel>(null)
  const [hit, setHit] = useState<MapHit | null>(null)

  // Weapons placed by the visitor (gone when the app closes)
  const [placed, setPlaced] = useState<PlacedWeapon[]>([])
  const [placing, setPlacing] = useState<Weapon | null>(null)
  const nextId = useRef(1)

  // Air defence coverage: a system chosen in the panel, or the one site tapped on the map
  const [defenceId, setDefenceId] = useState<number | null>(null)
  const [siteId, setSiteId] = useState<number | null>(null)
  const [coverage, setCoverage] = useState<FeatureCollection>(EMPTY)
  const [coverageLoading, setCoverageLoading] = useState(false)

  // Reach from the border
  const [reachOn, setReachOn] = useState(false)
  const [reach, setReach] = useState<FeatureCollection>(EMPTY)
  const [reachLoading, setReachLoading] = useState(false)
  const [reachError, setReachError] = useState('')

  // "Show on map" from the Events tab
  useEffect(() => {
    if (focus) mapRef.current?.flyTo(focus.center, focus.zoom)
  }, [focus])

  // ---------- What is visible ----------

  const isDefence = (w: Weapon) => DEFENCE_TYPES.includes(w.type_code)
  const attackWeapons = weapons.filter((w) => !isDefence(w))
  const defenceWeapons = weapons.filter(isDefence)
  const colorOfDefence = (w: Weapon) => defenceColor(w, defenceWeapons)

  const systemLabels = useMemo(
    () => Object.fromEntries(defenceWeapons.map((w) => [w.id, `${w.name} · ${w.range_km.toLocaleString()} km`])),
    [weapons],
  )

  const shownLocations = locations.filter((l) => shown[l.type_code as Category] !== false && inCountry(l.country_code, country))
  const shownEvents = events.filter((e) => inCountry(e.country_code, country) && (e.icon === 'fire' ? shown.sea_fires : shown.events))
  const shownLayers = useMemo(
    () =>
      layers
        .filter((l) => inCountry(l.country_code, country) && (l.side_id === null || !hiddenSides.includes(l.side_id)) && !hiddenLayers.includes(l.name))
        .map((l) => ({ ...l, geojson: { ...l.geojson, features: l.geojson.features.filter((f) => keepShape(f, shown)) } })),
    [layers, country, hiddenSides, hiddenLayers, shown],
  )
  const alertTypes = inCountry(ALERTS_COUNTRY, country) ? visibleAlertTypes(shown) : []
  const shownAlerts = { ...alerts, alerts: alerts.alerts.filter((a) => alertTypes.includes(a.type)) }

  const countries = findCountries(locations, events, layers, countryName)

  // How many of each type the selected country has (the map key only lists types it has)
  const counts: Partial<Record<Category, number>> = {}
  const add = (c: Category) => (counts[c] = (counts[c] ?? 0) + 1)
  for (const l of locations) if (inCountry(l.country_code, country)) add(l.type_code as Category)
  for (const e of events) if (inCountry(e.country_code, country)) add(e.icon === 'fire' ? 'sea_fires' : 'events')
  for (const l of layers)
    if (inCountry(l.country_code, country))
      for (const f of l.geojson.features) if (f.properties?.icon === 'fighting' || f.properties?.icon === 'explosion') add(f.properties.icon)

  const frontlineDate = layers
    .filter((l) => country !== ALL && l.country_code === country)
    .map((l) => l.snapshot_date)
    .sort()
    .pop()

  // ---------- Air defence coverage ----------

  const tappedSite = siteId === null ? undefined : locations.find((l) => l.id === siteId)
  const tappedSystem = tappedSite?.weapon_id ? defenceWeapons.find((w) => w.id === tappedSite.weapon_id) : undefined

  useEffect(() => {
    let system: Weapon | undefined
    let sites: [number, number][] = []
    if (tappedSite && tappedSystem) {
      system = tappedSystem
      sites = [[tappedSite.lng, tappedSite.lat]]
    } else if (defenceId !== null) {
      system = defenceWeapons.find((w) => w.id === defenceId)
      sites = locations.filter((l) => l.weapon_id === defenceId).map((l) => [l.lng, l.lat])
    }
    if (!system || sites.length === 0) {
      setCoverage(EMPTY)
      return
    }
    const chosen = system
    let cancelled = false
    setCoverageLoading(true)
    computeCoverage(sites, chosen.range_km)
      .then((area) => {
        if (cancelled || !area) return
        const dashed = chosen.type_code === 'radar'
        setCoverage({
          type: 'FeatureCollection',
          features: [{ ...area, properties: { color: colorOfDefence(chosen), label: systemLabels[chosen.id], dashed, fill: dashed ? 0 : 0.08 } }],
        })
        if (!tappedSite) mapRef.current?.fitBounds(areaBounds([area]))
      })
      .catch(() => {})
      .finally(() => !cancelled && setCoverageLoading(false))
    return () => {
      cancelled = true
    }
  }, [defenceId, siteId, locations, weapons])

  // ---------- Reach from the border ----------

  useEffect(() => {
    if (!reachOn || country === ALL) {
      setReach(EMPTY)
      return
    }
    let cancelled = false
    setReachLoading(true)
    setReachError('')
    computeReach(
      country,
      attackWeapons.filter((w) => w.country_code === country).map((w) => w.range_km),
    )
      .then((r) => {
        if (cancelled) return
        if (!r) {
          setReachError(t.noBorder)
          setReachOn(false)
          return
        }
        setReach(reachFeatures(r))
        mapRef.current?.fitBounds(areaBounds([r.rings[r.rings.length - 1]?.area ?? r.country]))
      })
      .catch(() => !cancelled && setReachError(t.loadFailed))
      .finally(() => !cancelled && setReachLoading(false))
    return () => {
      cancelled = true
    }
  }, [reachOn, country, weapons])

  // ---------- Actions ----------

  function selectCountry(code: string) {
    setCountry(code)
    setReachOn(false)
    setReachError('')
    setDefenceId(null)
    setSiteId(null)
    setHiddenSides([])
    setHiddenLayers([])
    setHit(null)
    if (code === ALL) return mapRef.current?.flyTo(START_CENTER, START_ZOOM)
    const box = countryBox(code, locations, events, layers)
    if (box) mapRef.current?.fitBounds(box)
  }

  function startPlacing(w: Weapon) {
    setPanel(null)
    setHit(null)
    setPlacing(w)
  }

  function place(center: [number, number]) {
    if (!placing) return
    const color = isDefence(placing) ? colorOfDefence(placing) : (placing.side_color ?? DEFAULT_RANGE_COLOR)
    setPlaced((list) => [...list, { id: nextId.current++, weapon: placing, center, color }])
    mapRef.current?.fitBounds(rangeBounds(center, placing.range_km))
    setPlacing(null)
  }

  function onHit(next: MapHit | null) {
    setHit(next)
    // A tapped air defence site shows its range until the card closes
    setSiteId(next?.kind === 'location' ? next.id : null)
    if (next?.kind === 'location') setDefenceId(null)
  }

  const toggle = (c: Category) => setShown((v) => ({ ...v, [c]: !v[c] }))
  const toggleIn = (list: (string | number)[], item: string | number) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item])

  // ---------- The info card ----------

  let card: { title: string; subtitle: string; lines: (string | null | undefined)[] } | null = null
  if (hit?.kind === 'location') {
    const p = hit.properties
    card = { title: p.name, subtitle: p.type_name, lines: [p.system || null, countryName(p.country_code), p.description] }
  } else if (hit?.kind === 'event') {
    const e = events.find((x) => x.id === hit.id)
    if (e) card = { title: e.title, subtitle: e.type_name, lines: [dateTime(e.occurred_at, lang), e.location_name ? t.target(e.location_name) : null, e.description] }
  } else if (hit?.kind === 'alert') {
    const p = hit.properties
    card = { title: p.name, subtitle: p.type_name, lines: [p.name_en, dateTime(p.started_at, lang)] }
  } else if (hit?.kind === 'shape') {
    const p = hit.properties
    card = { title: p.name ?? p.layer_name, subtitle: `${p.layer_name} · ${p.layer_date}`, lines: [p.description] }
  } else if (hit?.kind === 'weapon') {
    const p = hit.properties
    card = {
      title: p.name,
      subtitle: p.type_name,
      lines: [t.reaches(Number(p.range_km).toLocaleString()), p.owner, p.source ? t.source(p.source) : t.noSource, t.estimates],
    }
  }

  const ownerOf = (w: Weapon) => (w.side_name ? `${w.side_name}, ${w.country_name}` : w.country_name)
  const placedData = useMemo(() => placedFeatures(placed, ownerOf), [placed])
  const note =
    country === ALL ? t.chooseCountry : frontlineDate ? t.frontlinesAsOf(dateLong(frontlineDate, lang)) : t.noFrontlines

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {MAPTILER_KEY ? (
        <ConflictMap
          ref={mapRef}
          locations={shownLocations}
          events={shownEvents}
          layers={shownLayers}
          alerts={shownAlerts}
          systemLabels={systemLabels}
          placed={placedData}
          coverage={coverage}
          reach={reach}
          cluster={cluster}
          pickMode={placing !== null}
          onHit={onHit}
          onPress={place}
        />
      ) : (
        <Text style={styles.status}>Missing EXPO_PUBLIC_MAPTILER_KEY in mobile/.env</Text>
      )}

      {/* Top: the country chips and a short note */}
      <View style={[styles.top, { paddingTop: insets.top + space.sm }]} pointerEvents="box-none">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: space.xs, paddingHorizontal: space.md, flexDirection: rtl ? 'row-reverse' : 'row' }}
        >
          {[ALL, ...countries].map((code) => (
            <Pressable
              key={code}
              onPress={() => selectCountry(code)}
              style={[styles.chip, code === country && styles.chipActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: code === country }}
            >
              <Text style={[styles.chipText, code === country && { color: colors.onAccent }]}>{code === ALL ? t.allCountries : countryName(code)}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <Text style={[styles.note, { textAlign: rtl ? 'right' : 'left' }]}>{note}</Text>
        {failed && <Text style={[styles.note, { color: '#ff9b9e' }]}>{t.loadFailed}</Text>}
      </View>

      {/* Side: round buttons */}
      <View style={[styles.side, { top: insets.top + 110 }, rtl ? { left: space.md } : { right: space.md }]}>
        <RoundButton label={t.layers} glyph="≡" onPress={() => setPanel('legend')} />
        <RoundButton label={t.weapons} glyph="◎" onPress={() => setPanel('weapons')} />
        <RoundButton label={t.airDefence} glyph="⛨" onPress={() => setPanel('defence')} active={defenceId !== null} />
        <RoundButton label={t.group} glyph="⁂" onPress={() => setCluster((c) => !c)} active={cluster} />
      </View>

      {/* Bottom: placing a weapon, or the tapped item */}
      <View style={styles.bottom} pointerEvents="box-none">
        {placing ? (
          <View style={styles.banner}>
            <Text style={{ color: colors.text, flex: 1 }}>{t.tapToPlace(placing.name)}</Text>
            <Pressable onPress={() => setPlacing(null)} hitSlop={10}>
              <Text style={{ color: colors.muted }}>{t.cancel}</Text>
            </Pressable>
          </View>
        ) : card ? (
          <InfoCard {...card} onClose={() => onHit(null)} />
        ) : null}
      </View>

      <LegendSheet
        visible={panel === 'legend'}
        onClose={() => setPanel(null)}
        sides={sidesInCountry(layers, country)}
        hiddenSides={hiddenSides}
        onToggleSide={(id) => setHiddenSides((l) => toggleIn(l, id) as number[])}
        hiddenLayers={hiddenLayers}
        onToggleLayer={(name) => setHiddenLayers((l) => toggleIn(l, name) as string[])}
        shown={shown}
        onToggle={toggle}
        counts={counts}
        showSirens={inCountry(ALERTS_COUNTRY, country)}
        onShowAll={() => setShown(ALL_VISIBLE)}
      />
      <WeaponsSheet
        visible={panel === 'weapons'}
        onClose={() => setPanel(null)}
        weapons={attackWeapons.filter((w) => inCountry(w.country_code, country))}
        allCountries={country === ALL}
        onSelectCountry={selectCountry}
        placed={placed.filter((p) => !isDefence(p.weapon))}
        onPlace={startPlacing}
        onRemove={(id) => setPlaced((l) => l.filter((p) => p.id !== id))}
        onClearAll={() => setPlaced((l) => l.filter((p) => isDefence(p.weapon)))}
        reach={country === ALL ? null : { countryName: countryName(country), on: reachOn, loading: reachLoading, error: reachError }}
        onToggleReach={() => setReachOn((on) => !on)}
      />
      <DefenceSheet
        visible={panel === 'defence'}
        onClose={() => setPanel(null)}
        systems={defenceWeapons.filter((w) => inCountry(w.country_code, country))}
        allCountries={country === ALL}
        onSelectCountry={selectCountry}
        colorOf={colorOfDefence}
        sitesOf={(w) => locations.filter((l) => l.weapon_id === w.id).length}
        selectedId={defenceId}
        onSelect={(id) => {
          setSiteId(null)
          setHit(null)
          setDefenceId(id)
          if (id !== null) setPanel(null)
        }}
        loading={coverageLoading}
        placed={placed.filter((p) => isDefence(p.weapon))}
        onPlace={startPlacing}
        onRemove={(id) => setPlaced((l) => l.filter((p) => p.id !== id))}
        onClearAll={() => setPlaced((l) => l.filter((p) => !isDefence(p.weapon)))}
      />
    </View>
  )
}

function RoundButton({ label, glyph, onPress, active }: { label: string; glyph: string; onPress: () => void; active?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [styles.round, active && styles.roundActive, pressed && { opacity: 0.75 }]}
    >
      <Text style={[styles.roundGlyph, active && { color: colors.onAccent }]}>{glyph}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  status: { color: colors.text, padding: space.xl, marginTop: 120, textAlign: 'center' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, gap: space.xs },
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.overlay,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontSize: 14, fontWeight: '500' },
  note: {
    marginHorizontal: space.md,
    alignSelf: 'stretch',
    color: colors.text,
    fontSize: 12,
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowRadius: 4,
  },
  side: { position: 'absolute', gap: space.sm },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.overlay,
    borderWidth: 1,
    borderColor: colors.border,
  },
  roundActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  roundGlyph: { color: colors.text, fontSize: 20 },
  bottom: { position: 'absolute', left: space.md, right: space.md, bottom: space.md },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.overlay,
    borderWidth: 1,
    borderColor: colors.text,
  },
})
