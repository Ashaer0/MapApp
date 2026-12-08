// News from the feeds is published automatically. Here the admin hides what isn't about the conflict.
import { useCallback, useEffect, useState } from 'react'
import { FlatList, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native'
import * as WebBrowser from 'expo-web-browser'
import { deleteNews, fetchAdminNews, updateNewsStatus } from '../../api/admin'
import { getErrorMessage } from '../../api/client'
import { Button, ErrorText, Loading, Muted, Pill, Row, Segmented, styles as ui } from '../../components/ui'
import { confirm } from '../../lib/confirm'
import { dateTime } from '../../lib/format'
import { colors, space } from '../../lib/theme'
import type { AdminNewsItem, NewsStatus } from '../../lib/types'

type Show = NewsStatus | 'all'
const PAGE = 60

export default function AdminNews() {
  const [news, setNews] = useState<AdminNewsItem[] | null>(null)
  const [show, setShow] = useState<Show>('published')
  const [search, setSearch] = useState('')
  const [shownCount, setShownCount] = useState(PAGE)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    try {
      setNews(await fetchAdminNews())
      setError('')
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function setStatus(n: AdminNewsItem, status: NewsStatus) {
    setBusyId(n.id)
    try {
      await updateNewsStatus(n.id, status)
      setNews((list) => list?.map((x) => (x.id === n.id ? { ...x, status } : x)) ?? null)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  async function remove(n: AdminNewsItem) {
    if (!(await confirm('Delete this item?', "If it's still in the feed it comes back within 10 minutes. To keep it off the site, use Hide."))) return
    setBusyId(n.id)
    try {
      await deleteNews(n.id)
      setNews((list) => list?.filter((x) => x.id !== n.id) ?? null)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  const term = search.trim().toLowerCase()
  const shown = (news ?? []).filter((n) => (show === 'all' || n.status === show) && (!term || n.title.toLowerCase().includes(term)))
  const count = (s: Show) => (news ?? []).filter((n) => s === 'all' || n.status === s).length

  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: space.lg, gap: space.sm }}
      data={shown.slice(0, shownCount)}
      keyExtractor={(n) => String(n.id)}
      onEndReached={() => setShownCount((c) => c + PAGE)}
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
          <Muted>New items from the feeds go on the site straight away. Hide anything that isn't news about the conflict.</Muted>
          <Segmented
            value={show}
            onChange={(s) => {
              setShow(s)
              setShownCount(PAGE)
            }}
            options={[
              { value: 'published', label: `On the site ${news ? count('published') : ''}` },
              { value: 'draft', label: `Hidden ${news ? count('draft') : ''}` },
              { value: 'all', label: `All ${news ? count('all') : ''}` },
            ]}
          />
          <TextInput value={search} onChangeText={setSearch} placeholder="Search titles" placeholderTextColor={colors.muted} style={ui.input} />
          <ErrorText>{error}</ErrorText>
          {news === null && !error && <Loading />}
          {news && shown.length === 0 && <Muted>No news matches.</Muted>}
        </View>
      }
      renderItem={({ item: n }) => (
        <View style={[styles.item, n.status === 'draft' && { opacity: 0.6 }]}>
          <Row>
            {n.status === 'draft' && <Pill>Hidden</Pill>}
            <Text style={styles.meta}>
              {n.source_name} · {dateTime(n.published_at)}
            </Text>
          </Row>
          <Text style={[styles.title, { textAlign: n.lang === 'ar' ? 'right' : 'left' }]}>{n.title}</Text>
          <Row style={{ flexWrap: 'wrap' }}>
            {n.url && <Button small kind="ghost" title="Open" onPress={() => WebBrowser.openBrowserAsync(n.url!)} />}
            {n.status === 'published' ? (
              <Button small kind="ghost" title="Hide" busy={busyId === n.id} onPress={() => setStatus(n, 'draft')} />
            ) : (
              <Button small title="Show" busy={busyId === n.id} onPress={() => setStatus(n, 'published')} />
            )}
            <Button small kind="danger" title="Delete" disabled={busyId === n.id} onPress={() => remove(n)} />
          </Row>
        </View>
      )}
    />
  )
}

const styles = StyleSheet.create({
  item: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 12, padding: space.md, gap: space.sm },
  title: { color: colors.text, fontSize: 15, lineHeight: 22 },
  meta: { color: colors.muted, fontSize: 12 },
})
