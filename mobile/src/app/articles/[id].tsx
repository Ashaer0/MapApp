// One article
import { useEffect, useState } from 'react'
import { Share, Text, View } from 'react-native'
import { Stack, useLocalSearchParams } from 'expo-router'
import { Image } from 'expo-image'
import { articleImagePath, fetchArticle } from '../../api/public'
import { absoluteUrl, isNotFound } from '../../api/client'
import ArticleBody from '../../components/ArticleBody'
import { Button, Loading, Muted, Screen } from '../../components/ui'
import { useLang } from '../../lib/i18n'
import { dateLong } from '../../lib/format'
import { colors, space } from '../../lib/theme'
import type { Article } from '../../lib/types'

// The website's address of an article, for sharing
const SITE_URL = 'https://w3map.net'

export default function ArticleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { t } = useLang()
  const [article, setArticle] = useState<Article | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'missing' | 'failed'>('loading')

  useEffect(() => {
    fetchArticle(Number(id))
      .then((a) => {
        setArticle(a)
        setState('ok')
      })
      .catch((err) => setState(isNotFound(err) ? 'missing' : 'failed'))
  }, [id])

  const rtl = article?.lang === 'ar'
  const align = { textAlign: rtl ? 'right' : 'left' } as const

  return (
    <Screen>
      <Stack.Screen options={{ title: t.articles }} />
      {state === 'loading' && <Loading />}
      {state === 'missing' && <Muted>{t.articleMissing}</Muted>}
      {state === 'failed' && <Muted>{t.loadFailed}</Muted>}
      {article && (
        <View style={{ gap: space.md }}>
          <Text style={[{ color: colors.text, fontSize: 26, fontWeight: '700', lineHeight: 36 }, align]}>{article.title}</Text>
          <Text style={[{ color: colors.muted, fontSize: 13 }, align]}>{dateLong(article.published_at, article.lang)}</Text>
          {article.cover_image_id && (
            <Image
              source={{ uri: absoluteUrl(articleImagePath(article.cover_image_id)) }}
              style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 6, backgroundColor: colors.cardRaised }}
              contentFit="cover"
            />
          )}
          <ArticleBody text={article.body} rtl={rtl} />
          <Button
            title={rtl ? 'مشاركة' : 'Share'}
            kind="ghost"
            onPress={() => Share.share({ message: `${article.title}\n${SITE_URL}/articles/${article.id}` })}
          />
        </View>
      )}
    </Screen>
  )
}
