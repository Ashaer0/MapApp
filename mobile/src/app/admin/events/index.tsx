// Events: review what came in (unverified first), confirm it, mark it false, edit or delete it
import { useCallback, useState } from 'react'
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import { deleteEvent, fetchAdminEvents, updateEventStatus } from '../../../api/admin'
import { getErrorMessage } from '../../../api/client'
import { Button, ErrorText, Loading, Muted, Pill, Row, Segmented, styles as ui } from '../../../components/ui'
import { confirm } from '../../../lib/confirm'
import { dateTime } from '../../../lib/format'
import { useCountryName } from '../../../lib/useCountries'
import { colors, space } from '../../../lib/theme'
import type { AdminEvent, EventStatus } from '../../../lib/types'

type Filter = EventStatus | 'all'
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'unverified', label: 'Unverified' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'false', label: 'False' },
  { value: 'all', label: 'All' },
]
const STATUS_COLOR: Record<EventStatus, string> = { unverified: colors.warning, confirmed: colors.success, false: colors.muted }
const PAGE = 100

export default function AdminEvents() {
  const countryName = useCountryName()
  const [events, setEvents] = useState<AdminEvent[] | null>(null)
  const [filter, setFilter] = useState<Filter>('unverified')
  const [search, setSearch] = useState('')
  const [shownCount, setShownCount] = useState(PAGE)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    try {
      setEvents(await fetchAdminEvents())
      setError('')
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }, [])

  // Fresh every time the list shows (after adding or editing one)
  useFocusEffect(
    useCallback(() => {
      load()
    }, [load]),
  )

  async function setStatus(e: AdminEvent, status: EventStatus) {
    setBusyId(e.id)
    setError('')
    try {
      await updateEventStatus(e.id, status)
      setEvents((list) => list?.map((x) => (x.id === e.id ? { ...x, status } : x)) ?? null)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  async function remove(e: AdminEvent) {
    if (!(await confirm('Delete this event?', `"${e.title}" — this can't be undone.`))) return
    setBusyId(e.id)
    try {
      await deleteEvent(e.id)
      setEvents((list) => list?.filter((x) => x.id !== e.id) ?? null)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  const term = search.trim().toLowerCase()
  const shown = (events ?? []).filter((e) => (filter === 'all' || e.status === filter) && (!term || e.title.toLowerCase().includes(term)))
  const count = (f: Filter) => (events ?? []).filter((e) => f === 'all' || e.status === f).length

  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: space.lg, gap: space.sm }}
      data={shown.slice(0, shownCount)}
      keyExtractor={(e) => String(e.id)}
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
          <Button title="Add event" onPress={() => router.push({ pathname: '/admin/events/[id]', params: { id: 'new' } })} />
          <Segmented
            value={filter}
            onChange={(f) => {
              setFilter(f)
              setShownCount(PAGE)
            }}
            options={FILTERS.map((f) => ({ ...f, label: events ? `${f.label} ${count(f.value)}` : f.label }))}
          />
          <TextInput value={search} onChangeText={setSearch} placeholder="Search titles" placeholderTextColor={colors.muted} style={ui.input} />
          <ErrorText>{error}</ErrorText>
          {events === null && !error && <Loading />}
          {events && shown.length === 0 && <Muted>No events match.</Muted>}
        </View>
      }
      onEndReached={() => setShownCount((n) => n + PAGE)}
      renderItem={({ item: e }) => (
        <View style={styles.item}>
          <Pressable onPress={() => router.push({ pathname: '/admin/events/[id]', params: { id: String(e.id) } })} style={{ gap: 4 }}>
            <Row>
              <Pill color={STATUS_COLOR[e.status]}>{e.status}</Pill>
              <Text style={styles.meta}>{dateTime(e.occurred_at)}</Text>
            </Row>
            <Text style={styles.title}>{e.title}</Text>
            <Text style={styles.meta}>
              {e.type_name} · {countryName(e.country_code)} · {e.created_by_username}
            </Text>
          </Pressable>
          <Row style={{ flexWrap: 'wrap' }}>
            {e.status !== 'confirmed' && <Button small title="Confirm" busy={busyId === e.id} onPress={() => setStatus(e, 'confirmed')} />}
            {e.status !== 'false' && <Button small kind="ghost" title="Mark false" disabled={busyId === e.id} onPress={() => setStatus(e, 'false')} />}
            {e.status !== 'unverified' && <Button small kind="ghost" title="Unverified" disabled={busyId === e.id} onPress={() => setStatus(e, 'unverified')} />}
            <Button small kind="danger" title="Delete" disabled={busyId === e.id} onPress={() => remove(e)} />
          </Row>
        </View>
      )}
    />
  )
}

const styles = StyleSheet.create({
  item: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 12, padding: space.md, gap: space.sm },
  title: { color: colors.text, fontSize: 16, fontWeight: '600', writingDirection: 'auto' },
  meta: { color: colors.muted, fontSize: 12 },
})
