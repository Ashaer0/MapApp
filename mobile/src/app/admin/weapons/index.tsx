// Weapons and air defence systems: what each side has and how far it reaches
import { useCallback, useState } from 'react'
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import { fetchWeapons } from '../../../api/public'
import { getErrorMessage } from '../../../api/client'
import { Button, ErrorText, Loading, Muted } from '../../../components/ui'
import { colors, space } from '../../../lib/theme'
import type { Weapon } from '../../../lib/types'

export default function AdminWeapons() {
  const [weapons, setWeapons] = useState<Weapon[] | null>(null)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    try {
      setWeapons(await fetchWeapons())
      setError('')
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      load()
    }, [load]),
  )

  // One section per country, longest range first
  const byCountry = new Map<string, Weapon[]>()
  for (const w of weapons ?? []) byCountry.set(w.country_name, [...(byCountry.get(w.country_name) ?? []), w])
  const sections = [...byCountry.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([title, data]) => ({ title, data: data.sort((a, b) => b.range_km - a.range_km) }))

  return (
    <SectionList
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: space.lg, gap: space.xs }}
      sections={sections}
      keyExtractor={(w) => String(w.id)}
      stickySectionHeadersEnabled={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.text}
          onRefresh={async () => {
            setRefreshing(true)
            await load()
            setRefreshing(false)
          }}
        />
      }
      ListHeaderComponent={
        <View style={{ gap: space.sm, marginBottom: space.sm }}>
          <Button title="Add weapon" onPress={() => router.push({ pathname: '/admin/weapons/[id]', params: { id: 'new' } })} />
          <ErrorText>{error}</ErrorText>
          {weapons === null && !error && <Loading />}
          {weapons?.length === 0 && <Muted>No weapons yet.</Muted>}
        </View>
      }
      renderSectionHeader={({ section }) => <Text style={styles.section}>{section.title}</Text>}
      renderItem={({ item: w }) => (
        <Pressable
          style={({ pressed }) => [styles.item, pressed && { opacity: 0.7 }]}
          onPress={() => router.push({ pathname: '/admin/weapons/[id]', params: { id: String(w.id) } })}
        >
          <View style={[styles.dot, { backgroundColor: w.side_color ?? '#9fb3c8' }]} />
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{w.name}</Text>
            <Text style={styles.meta}>
              {w.type_name}
              {w.side_name ? ` · ${w.side_name}` : ''}
            </Text>
          </View>
          <Text style={styles.km}>{w.range_km.toLocaleString()} km</Text>
        </Pressable>
      )}
    />
  )
}

const styles = StyleSheet.create({
  section: { color: colors.muted, fontSize: 12, fontWeight: '600', letterSpacing: 1, textTransform: 'uppercase', marginTop: space.md, marginBottom: space.xs },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, backgroundColor: colors.card, borderRadius: 10, marginBottom: space.xs },
  dot: { width: 10, height: 10, borderRadius: 5 },
  title: { color: colors.text, fontSize: 15, fontWeight: '600' },
  meta: { color: colors.muted, fontSize: 12 },
  km: { color: colors.text, fontVariant: ['tabular-nums'] },
})
