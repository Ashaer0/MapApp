// The panels of the Map tab: the map key (what to show), weapons, air defence, and the info card of a tapped item.
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native'
import { Image } from 'expo-image'
import Sheet from './Sheet'
import { Button, Muted, SectionLabel } from './ui'
import { colors, radius, space } from '../lib/theme'
import { useLang } from '../lib/i18n'
import type { Category, LegendSide, Visible } from '../lib/filters'
import { DEFAULT_RANGE_COLOR, type PlacedWeapon } from '../lib/geo'
import type { Weapon } from '../lib/types'
import { ALERT_COLORS } from '../map/ConflictMap'

const TYPE_ICONS: Partial<Record<Category, any>> = {
  military_base: require('../../assets/map-icons/military_base.png'),
  airport: require('../../assets/map-icons/airport.png'),
  naval_base: require('../../assets/map-icons/naval_base.png'),
  air_defence: require('../../assets/map-icons/air_defence.png'),
  radar: require('../../assets/map-icons/radar.png'),
  missile_base: require('../../assets/map-icons/missile_base.png'),
  fighting: require('../../assets/map-icons/fighting.png'),
  explosion: require('../../assets/map-icons/explosion.png'),
}

const TYPE_LABELS: { category: Category; en: string; ar: string }[] = [
  { category: 'military_base', en: 'Military bases', ar: 'قواعد عسكرية' },
  { category: 'airport', en: 'Airports', ar: 'مطارات' },
  { category: 'naval_base', en: 'Naval bases', ar: 'قواعد بحرية' },
  { category: 'air_defence', en: 'Air defence', ar: 'دفاع جوي' },
  { category: 'radar', en: 'Radars', ar: 'رادارات' },
  { category: 'missile_base', en: 'Missile bases', ar: 'قواعد صواريخ' },
  { category: 'events', en: 'Strikes', ar: 'ضربات' },
  { category: 'sea_fires', en: 'Sea fires (satellite)', ar: 'حرائق في البحر (أقمار صناعية)' },
  { category: 'frontlines', en: 'Frontlines', ar: 'خطوط الجبهات' },
  { category: 'fighting', en: 'Fighting', ar: 'اشتباكات' },
  { category: 'explosion', en: 'Explosions', ar: 'انفجارات' },
]

function Toggle({ label, value, onChange, mark }: { label: string; value: boolean; onChange: () => void; mark?: React.ReactNode }) {
  return (
    <Pressable style={styles.toggle} onPress={onChange} accessibilityRole="switch" accessibilityState={{ checked: value }}>
      <View style={styles.mark}>{mark}</View>
      <Text style={[styles.toggleText, !value && { color: colors.muted }]}>{label}</Text>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: '#3d4652', false: colors.border }} thumbColor={value ? colors.text : colors.muted} />
    </Pressable>
  )
}

const dot = (color: string, size = 12) => <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, borderWidth: 1.5, borderColor: '#fff' }} />

// ---------- The map key ----------

export function LegendSheet(props: {
  visible: boolean
  onClose: () => void
  sides: LegendSide[]
  hiddenSides: number[]
  onToggleSide: (id: number) => void
  hiddenLayers: string[]
  onToggleLayer: (name: string) => void
  shown: Visible
  onToggle: (c: Category) => void
  counts: Partial<Record<Category, number>>
  showSirens: boolean
  onShowAll: () => void
}) {
  const { t, lang, rtl } = useLang()
  const rows = TYPE_LABELS.filter((r) => r.category === 'frontlines' || (props.counts[r.category] ?? 0) > 0)
  const mark = (c: Category) =>
    TYPE_ICONS[c] ? (
      <Image source={TYPE_ICONS[c]} style={{ width: 22, height: 22 }} contentFit="contain" />
    ) : c === 'sea_fires' ? (
      dot('#ff2a14', 10)
    ) : c === 'frontlines' ? (
      <View style={{ width: 20, height: 4, backgroundColor: '#e5484d', borderRadius: 2 }} />
    ) : (
      dot('#E53935')
    )

  return (
    <Sheet visible={props.visible} title={t.layers} onClose={props.onClose} closeLabel={t.close} rtl={rtl}>
      {props.sides.length > 0 && (
        <>
          <SectionLabel>{t.sides}</SectionLabel>
          {props.sides.map((s) => (
            <View key={s.id} style={{ gap: 2 }}>
              <Toggle label={s.name} value={!props.hiddenSides.includes(s.id)} onChange={() => props.onToggleSide(s.id)} mark={dot(s.color, 14)} />
              {s.layers.length > 1 &&
                !props.hiddenSides.includes(s.id) &&
                s.layers.map((name) => (
                  <View key={name} style={{ paddingStart: 28 }}>
                    <Toggle label={name} value={!props.hiddenLayers.includes(name)} onChange={() => props.onToggleLayer(name)} />
                  </View>
                ))}
            </View>
          ))}
        </>
      )}

      {props.showSirens && (
        <>
          <SectionLabel>{t.sirens}</SectionLabel>
          <Toggle label={t.rockets} value={props.shown.rockets} onChange={() => props.onToggle('rockets')} mark={dot(ALERT_COLORS.rockets)} />
          <Toggle label={t.drones} value={props.shown.drones} onChange={() => props.onToggle('drones')} mark={dot(ALERT_COLORS.drone)} />
        </>
      )}

      <SectionLabel>{t.onTheMap}</SectionLabel>
      {rows.map((r) => (
        <Toggle
          key={r.category}
          label={`${lang === 'ar' ? r.ar : r.en}${props.counts[r.category] ? ` (${props.counts[r.category]})` : ''}`}
          value={props.shown[r.category]}
          onChange={() => props.onToggle(r.category)}
          mark={mark(r.category)}
        />
      ))}
      <Button title={t.showAll} kind="ghost" small onPress={props.onShowAll} />
    </Sheet>
  )
}

// ---------- Weapons ----------

const ownerOf = (w: Weapon) => (w.side_name ? `${w.side_name}, ${w.country_name}` : w.country_name)

function groupByOwner(weapons: Weapon[]) {
  const groups: { owner: string; color: string; weapons: Weapon[] }[] = []
  for (const w of weapons) {
    let g = groups.find((x) => x.owner === ownerOf(w))
    if (!g) groups.push((g = { owner: ownerOf(w), color: w.side_color ?? DEFAULT_RANGE_COLOR, weapons: [] }))
    g.weapons.push(w)
  }
  for (const g of groups) g.weapons.sort((a, b) => a.range_km - b.range_km)
  return groups
}

// "All countries": the countries that have weapons, to choose one
function CountryList({ weapons, onSelect }: { weapons: Weapon[]; onSelect: (code: string) => void }) {
  const { t } = useLang()
  const list = new Map<string, { name: string; count: number; longest: number }>()
  for (const w of weapons) {
    const c = list.get(w.country_code) ?? { name: w.country_name, count: 0, longest: 0 }
    c.count++
    c.longest = Math.max(c.longest, w.range_km)
    list.set(w.country_code, c)
  }
  return (
    <>
      <Muted>{t.countriesWithWeapons}</Muted>
      {[...list.entries()]
        .sort((a, b) => a[1].name.localeCompare(b[1].name))
        .map(([code, c]) => (
          <Pressable key={code} style={styles.listRow} onPress={() => onSelect(code)}>
            <Text style={styles.rowTitle}>{c.name}</Text>
            <Text style={styles.rowMeta}>
              {c.count} · {c.longest.toLocaleString()} km
            </Text>
          </Pressable>
        ))}
    </>
  )
}

export function WeaponsSheet(props: {
  visible: boolean
  onClose: () => void
  weapons: Weapon[] // the selected country's attack weapons (or all of them in "All countries")
  allCountries: boolean
  onSelectCountry: (code: string) => void
  placed: PlacedWeapon[]
  onPlace: (w: Weapon) => void
  onRemove: (id: number) => void
  onClearAll: () => void
  reach: { countryName: string; on: boolean; loading: boolean; error: string } | null
  onToggleReach: () => void
}) {
  const { t, rtl } = useLang()
  return (
    <Sheet visible={props.visible} title={t.weapons} onClose={props.onClose} closeLabel={t.close} rtl={rtl}>
      {props.allCountries ? (
        <CountryList weapons={props.weapons} onSelect={props.onSelectCountry} />
      ) : (
        <>
          {props.reach && (
            <View style={{ gap: space.xs }}>
              <Toggle label={t.reachFromBorder(props.reach.countryName)} value={props.reach.on} onChange={props.onToggleReach} />
              {props.reach.loading && <Muted>{t.loading}</Muted>}
              {props.reach.error ? <Text style={{ color: '#ff9b9e' }}>{props.reach.error}</Text> : null}
            </View>
          )}
          {props.weapons.length === 0 ? (
            <Muted>{t.noWeapons}</Muted>
          ) : (
            <>
              <Muted>{t.pickWeapon}</Muted>
              {groupByOwner(props.weapons).map((g) => (
                <View key={g.owner} style={{ gap: space.xs }}>
                  <View style={styles.groupHead}>
                    {dot(g.color, 10)}
                    <Text style={styles.groupTitle}>{g.owner}</Text>
                  </View>
                  {g.weapons.map((w) => (
                    <Pressable key={w.id} style={styles.listRow} onPress={() => props.onPlace(w)} accessibilityRole="button">
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowTitle}>{w.name}</Text>
                        <Text style={styles.rowMeta}>{w.type_name}</Text>
                      </View>
                      <Text style={styles.rowKm}>{w.range_km.toLocaleString()} km</Text>
                    </Pressable>
                  ))}
                </View>
              ))}
            </>
          )}
        </>
      )}
      <PlacedList placed={props.placed} onRemove={props.onRemove} onClearAll={props.onClearAll} />
    </Sheet>
  )
}

function PlacedList({ placed, onRemove, onClearAll }: { placed: PlacedWeapon[]; onRemove: (id: number) => void; onClearAll: () => void }) {
  const { t } = useLang()
  if (placed.length === 0) return null
  return (
    <View style={{ gap: space.xs }}>
      <SectionLabel>{t.onTheMap}</SectionLabel>
      {placed.map((p) => (
        <View key={p.id} style={styles.listRow}>
          {dot(p.color, 10)}
          <Text style={[styles.rowTitle, { flex: 1 }]}>{p.weapon.name}</Text>
          <Button title="✕" kind="ghost" small onPress={() => onRemove(p.id)} />
        </View>
      ))}
      <Button title={t.clearAll} kind="ghost" small onPress={onClearAll} />
    </View>
  )
}

// ---------- Air defence ----------

export function DefenceSheet(props: {
  visible: boolean
  onClose: () => void
  systems: Weapon[]
  allCountries: boolean
  onSelectCountry: (code: string) => void
  colorOf: (w: Weapon) => string
  sitesOf: (w: Weapon) => number
  selectedId: number | null
  onSelect: (id: number | null) => void
  loading: boolean
  placed: PlacedWeapon[]
  onPlace: (w: Weapon) => void
  onRemove: (id: number) => void
  onClearAll: () => void
}) {
  const { t, rtl } = useLang()
  return (
    <Sheet visible={props.visible} title={t.airDefence} onClose={props.onClose} closeLabel={t.close} rtl={rtl}>
      {props.allCountries ? (
        <CountryList weapons={props.systems} onSelect={props.onSelectCountry} />
      ) : props.systems.length === 0 ? (
        <Muted>{t.noWeapons}</Muted>
      ) : (
        <>
          <Muted>{t.pickSystem}</Muted>
          {props.loading && <Muted>{t.loading}</Muted>}
          {[...props.systems]
            .sort((a, b) => a.range_km - b.range_km)
            .map((w) => {
              const sites = props.sitesOf(w)
              const selected = props.selectedId === w.id
              return (
                <View key={w.id} style={[styles.listRow, selected && styles.rowSelected]}>
                  {dot(props.colorOf(w), 12)}
                  <Pressable style={{ flex: 1 }} onPress={() => props.onSelect(selected ? null : w.id)} disabled={sites === 0}>
                    <Text style={styles.rowTitle}>{w.name}</Text>
                    <Text style={styles.rowMeta}>
                      {w.type_name} · {w.range_km.toLocaleString()} km · {t.sites(sites)}
                    </Text>
                  </Pressable>
                  <Button title="+" kind="ghost" small onPress={() => props.onPlace(w)} />
                </View>
              )
            })}
        </>
      )}
      <PlacedList placed={props.placed} onRemove={props.onRemove} onClearAll={props.onClearAll} />
    </Sheet>
  )
}

// ---------- What was tapped ----------

export function InfoCard({ title, subtitle, lines, onClose }: { title: string; subtitle: string; lines: (string | null | undefined)[]; onClose: () => void }) {
  return (
    <View style={styles.info}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.sm }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.infoTitle}>{title}</Text>
          {subtitle ? <Text style={styles.infoSubtitle}>{subtitle}</Text> : null}
        </View>
        <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
          <Text style={{ color: colors.muted, fontSize: 18 }}>✕</Text>
        </Pressable>
      </View>
      {lines.filter(Boolean).map((line, i) => (
        <Text key={i} style={styles.infoLine}>
          {line}
        </Text>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 40 },
  mark: { width: 24, alignItems: 'center' },
  toggleText: { flex: 1, color: colors.text, fontSize: 15 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.cardRaised,
  },
  rowSelected: { borderWidth: 1, borderColor: colors.text },
  rowTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  rowMeta: { color: colors.muted, fontSize: 13 },
  rowKm: { color: colors.text, fontSize: 14, fontVariant: ['tabular-nums'] },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm },
  groupTitle: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  info: {
    backgroundColor: colors.overlay,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.xs,
  },
  infoTitle: { color: colors.text, fontSize: 17, fontWeight: '700', writingDirection: 'auto' },
  infoSubtitle: { color: colors.muted, fontSize: 13 },
  infoLine: { color: colors.text, fontSize: 14, writingDirection: 'auto' },
})
