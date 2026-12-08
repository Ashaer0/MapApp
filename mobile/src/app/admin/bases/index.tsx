// Bases, airports, air defence sites…: search, filter by country and type, edit, delete
import { useCallback, useState } from 'react'
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import { fetchLocations } from '../../../api/public'
import { deleteLocation } from '../../../api/admin'
import { getErrorMessage } from '../../../api/client'
import { Button, ErrorText, Loading, Muted, Row, Select, styles as ui } from '../../../components/ui'
import { confirm } from '../../../lib/confirm'
import { useCountryName } from '../../../lib/useCountries'
import { useMapData } from '../../../lib/data'
import { colors, space } from '../../../lib/theme'
import type { MapLocation } from '../../../lib/types'

const PAGE = 80
const ANY = ''

export default function AdminBases() {
  const countryName = useCountryName()
  const { reload } = useMapData()
  const [bases, setBases] = useState<MapLocation[] | null>(null)
  const [country, setCountry] = useState(ANY)
  const [type, setType] = useState(ANY)
  const [search, setSearch] = useState('')
  const [shownCount, setShownCount] = useState(PAGE)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    try {
      setBases(await fetchLocations())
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

  async function remove(b: MapLocation) {
    if (!(await confirm('Delete this base?', `"${b.name}" — this can't be undone.`))) return
    try {
      await deleteLocation(b.id)
      setBases((list) => list?.filter((x) => x.id !== b.id) ?? null)
      reload()
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  const all = bases ?? []
  const term = search.trim().toLowerCase()
  const shown = all.filter(
    (b) => (country === ANY || b.country_code === country) && (type === ANY || b.type_code === type) && (!term || b.name.toLowerCase().includes(term)),
  )
  const countries = [...new Set(all.map((b) => b.country_code))].sort((a, b) => countryName(a).localeCompare(countryName(b)))
  const types = [...new Map(all.map((b) => [b.type_code, b.type_name])).entries()]

  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: space.lg, gap: space.xs }}
      data={shown.slice(0, shownCount)}
      keyExtractor={(b) => String(b.id)}
      onEndReached={() => setShownCount((n) => n + PAGE)}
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
          <Button title="Add base" onPress={() => router.push({ pathname: '/admin/bases/[id]', params: { id: 'new' } })} />
          <Row>
            <View style={{ flex: 1 }}>
              <Select
                label="Country"
                value={country}
                onChange={setCountry}
                searchable
                options={[{ value: ANY, label: 'All countries' }, ...countries.map((c) => ({ value: c, label: countryName(c) }))]}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Select label="Type" value={type} onChange={setType} options={[{ value: ANY, label: 'All types' }, ...types.map(([value, label]) => ({ value, label }))]} />
            </View>
          </Row>
          <TextInput value={search} onChangeText={setSearch} placeholder="Search names" placeholderTextColor={colors.muted} style={ui.input} />
          <ErrorText>{error}</ErrorText>
          {bases === null && !error && <Loading />}
          {bases && <Muted>{shown.length.toLocaleString()} bases</Muted>}
        </View>
      }
      renderItem={({ item: b }) => (
        <Pressable
          style={({ pressed }) => [styles.item, pressed && { opacity: 0.7 }]}
          onPress={() => router.push({ pathname: '/admin/bases/[id]', params: { id: String(b.id) } })}
          onLongPress={() => remove(b)}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{b.name}</Text>
            <Text style={styles.meta}>
              {b.type_name} · {countryName(b.country_code)}
            </Text>
          </View>
          <Text style={{ color: colors.muted, fontSize: 20 }}>›</Text>
        </Pressable>
      )}
      ListFooterComponent={bases && bases.length > 0 ? <Muted style={{ marginTop: space.md }}>Long-press a base to delete it.</Muted> : undefined}
    />
  )
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, backgroundColor: colors.card, borderRadius: 10 },
  title: { color: colors.text, fontSize: 15, fontWeight: '600', writingDirection: 'auto' },
  meta: { color: colors.muted, fontSize: 12 },
})
