// Articles: drafts and published ones, newest first
import { useCallback, useState } from 'react'
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import { fetchAdminArticles } from '../../../api/admin'
import { getErrorMessage } from '../../../api/client'
import { Button, ErrorText, Loading, Muted, Pill, Row } from '../../../components/ui'
import { dateTime } from '../../../lib/format'
import { colors, space } from '../../../lib/theme'
import type { ArticleSummary } from '../../../lib/types'

export default function AdminArticles() {
  const [articles, setArticles] = useState<ArticleSummary[] | null>(null)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    try {
      setArticles(await fetchAdminArticles())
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

  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: space.lg, gap: space.sm }}
      data={articles ?? []}
      keyExtractor={(a) => String(a.id)}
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
          <Button title="New article" onPress={() => router.push({ pathname: '/admin/articles/[id]', params: { id: 'new' } })} />
          <Muted>Drafts are only seen here. Published articles are on the website and in the app.</Muted>
          <ErrorText>{error}</ErrorText>
          {articles === null && !error && <Loading />}
          {articles?.length === 0 && <Muted>No articles yet.</Muted>}
        </View>
      }
      renderItem={({ item: a }) => (
        <Pressable
          style={({ pressed }) => [styles.item, a.status === 'draft' && { opacity: 0.75 }, pressed && { opacity: 0.6 }]}
          onPress={() => router.push({ pathname: '/admin/articles/[id]', params: { id: String(a.id) } })}
        >
          <Row>
            {a.status === 'draft' ? <Pill>Draft</Pill> : <Pill color={colors.success}>Published</Pill>}
            <Text style={styles.meta}>
              {a.language === 'ar' ? 'Arabic' : 'English'}
              {a.country_code ? ` · ${a.country_code}` : ''}
              {a.published_at ? ` · ${dateTime(a.published_at)}` : ''}
            </Text>
          </Row>
          <Text style={[styles.title, { textAlign: a.language === 'ar' ? 'right' : 'left' }]}>{a.title}</Text>
        </Pressable>
      )}
    />
  )
}

const styles = StyleSheet.create({
  item: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 12, padding: space.md, gap: space.sm },
  title: { color: colors.text, fontSize: 16, fontWeight: '600' },
  meta: { color: colors.muted, fontSize: 12 },
})
