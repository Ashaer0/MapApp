// News from the RSS feeds: the newest first, refreshed every 2 minutes. Tapping one opens the article in the browser.
import { useCallback, useEffect, useState } from 'react'
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native'
import * as WebBrowser from 'expo-web-browser'
import { fetchNews } from '../../api/public'
import { Loading, Muted, Segmented } from '../../components/ui'
import { useLang } from '../../lib/i18n'
import { timeAgo } from '../../lib/format'
import { colors, space } from '../../lib/theme'
import type { NewsItem } from '../../lib/types'

const REFRESH_MS = 2 * 60 * 1000
type NewsLang = 'all' | 'en' | 'ar'

export default function NewsScreen() {
  const { t, lang } = useLang()
  const [newsLang, setNewsLang] = useState<NewsLang>('all')
  const [news, setNews] = useState<NewsItem[] | null>(null)
  const [error, setError] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    try {
      setNews(await fetchNews(newsLang === 'all' ? undefined : newsLang))
      setError(false)
    } catch {
      setError(true)
    }
  }, [newsLang])

  useEffect(() => {
    load()
    const timer = setInterval(load, REFRESH_MS)
    return () => clearInterval(timer)
  }, [load])

  async function refresh() {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }

  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: space.lg, gap: space.sm }}
      data={news ?? []}
      keyExtractor={(n) => String(n.id)}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.text} />}
      ListHeaderComponent={
        <View style={{ gap: space.sm, marginBottom: space.sm }}>
          <Segmented
            value={newsLang}
            onChange={setNewsLang}
            options={[
              { value: 'all', label: t.both },
              { value: 'ar', label: 'عربي' },
              { value: 'en', label: 'English' },
            ]}
          />
          {error && <Text style={{ color: '#ff9b9e' }}>{t.loadFailed}</Text>}
          {news === null && !error && <Loading />}
          {news?.length === 0 && <Muted>{t.noNews}</Muted>}
        </View>
      }
      renderItem={({ item }) => (
        <Pressable
          style={({ pressed }) => [styles.item, pressed && { opacity: 0.7 }]}
          onPress={() => item.url && WebBrowser.openBrowserAsync(item.url)}
          accessibilityRole="link"
        >
          <Text style={styles.meta}>
            {timeAgo(item.published_at, t, lang)} · {item.source_name}
          </Text>
          <Text style={[styles.title, { textAlign: item.lang === 'ar' ? 'right' : 'left' }]}>{item.title}</Text>
        </Pressable>
      )}
    />
  )
}

const styles = StyleSheet.create({
  item: { paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border, gap: 4 },
  meta: { color: colors.muted, fontSize: 12 },
  title: { color: colors.text, fontSize: 16, lineHeight: 23 },
})
