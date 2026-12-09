// Articles written by the team
import { useCallback, useEffect, useState } from 'react'
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Image } from 'expo-image'
import { ARTICLES_PAGE_SIZE, articleImagePath, fetchArticles } from '../../api/public'
import { absoluteUrl } from '../../api/client'
import { Loading, Muted } from '../../components/ui'
import { useLang } from '../../lib/i18n'
import { dateLong } from '../../lib/format'
import { colors, radius, space } from '../../lib/theme'
import type { ArticleSummary } from '../../lib/types'

export default function ArticlesScreen() {
  const { t } = useLang()
  const [articles, setArticles] = useState<ArticleSummary[] | null>(null)
  const [error, setError] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [page, setPage] = useState(1)
  const [more, setMore] = useState(false) // the last page was full: there may be older ones
  const [loadingMore, setLoadingMore] = useState(false)

  const load = useCallback(async () => {
    try {
      const first = await fetchArticles(1)
      setArticles(first)
      setPage(1)
      setMore(first.length === ARTICLES_PAGE_SIZE)
      setError(false)
    } catch {
      setError(true)
    }
  }, [])

  async function loadMore() {
    if (!more || loadingMore) return
    setLoadingMore(true)
    try {
      const next = await fetchArticles(page + 1)
      setArticles((list) => [...(list ?? []), ...next.filter((a) => !list?.some((b) => b.id === a.id))])
      setPage(page + 1)
      setMore(next.length === ARTICLES_PAGE_SIZE)
    } catch {
      // stays as it is; scrolling again tries again
    } finally {
      setLoadingMore(false)
    }
  }

  useEffect(() => {
    load()
  }, [load])

  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: space.lg, gap: space.lg }}
      data={articles ?? []}
      keyExtractor={(a) => String(a.id)}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      ListFooterComponent={loadingMore ? <Loading /> : undefined}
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
        <>
          {error && <Text style={{ color: '#ff9b9e' }}>{t.loadFailed}</Text>}
          {articles === null && !error && <Loading />}
          {articles?.length === 0 && <Muted>{t.noArticles}</Muted>}
        </>
      }
      renderItem={({ item }) => {
        const rtl = item.language === 'ar'
        return (
          <Pressable
            style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]}
            onPress={() => router.push({ pathname: '/articles/[id]', params: { id: String(item.id) } })}
            accessibilityRole="link"
          >
            {item.cover_image_id && (
              <Image source={{ uri: absoluteUrl(articleImagePath(item.cover_image_id)) }} style={styles.cover} contentFit="cover" transition={150} />
            )}
            <View style={{ padding: space.md, gap: 4 }}>
              <Text style={[styles.title, { textAlign: rtl ? 'right' : 'left' }]}>{item.title}</Text>
              {item.summary ? <Text style={[styles.summary, { textAlign: rtl ? 'right' : 'left' }]}>{item.summary}</Text> : null}
              <Text style={[styles.date, { textAlign: rtl ? 'right' : 'left' }]}>{[dateLong(item.published_at, item.language), item.country_name].filter(Boolean).join(' · ')}</Text>
            </View>
          </Pressable>
        )
      }}
    />
  )
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  cover: { width: '100%', aspectRatio: 16 / 9, backgroundColor: colors.cardRaised },
  title: { color: colors.text, fontSize: 18, fontWeight: '700', lineHeight: 26 },
  summary: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  date: { color: colors.muted, fontSize: 12 },
})
