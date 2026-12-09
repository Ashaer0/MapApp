// Write or change an article: title, summary, cover, country, place, the text, preview, publish.
// The backend keeps the text as HTML (the website's editor makes it). On the phone it is edited as simple
// Markdown: turned from HTML when the article opens, and back to HTML when it is saved.
import { useEffect, useRef, useState } from 'react'
import { Text, TextInput, View } from 'react-native'
import { Stack, router, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router'
import { Image } from 'expo-image'
import { createArticle, deleteArticle, fetchAdminArticle, updateArticle, uploadArticleImage } from '../../../api/admin'
import { absoluteUrl, getErrorMessage } from '../../../api/client'
import { articleImagePath } from '../../../api/public'
import ArticleBody from '../../../components/ArticleBody'
import CountryField from '../../../components/CountryField'
import LocationField from '../../../components/LocationField'
import { htmlToMarkdown, markdownToHtml } from '../../../lib/articleHtml'
import { Button, Card, ErrorText, Field, Loading, Muted, Row, Screen, Segmented, SuccessText, styles as ui } from '../../../components/ui'
import { confirm } from '../../../lib/confirm'
import { pickPicture } from '../../../lib/pickFile'
import { colors, space } from '../../../lib/theme'
import type { Article, ArticleInput, ArticleStatus } from '../../../lib/types'

// The form: like ArticleInput, but the text is Markdown
const EMPTY: ArticleInput = { title: '', summary: '', body: '', language: 'ar', country: null, lng: null, lat: null, cover_image_id: null, status: 'draft' }

export default function ArticleEditor() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const navigation = useNavigation()
  const [article, setArticle] = useState<Article | null>(null) // null = not saved yet
  const [form, setForm] = useState<ArticleInput>(EMPTY)
  const [loaded, setLoaded] = useState(id === 'new')
  const [mode, setMode] = useState<'write' | 'preview'>('write')
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const selection = useRef({ start: 0, end: 0 }) // where the cursor is in the text, for "Insert picture"

  useEffect(() => {
    if (id === 'new') return
    fetchAdminArticle(Number(id))
      .then((a) => {
        setArticle(a)
        setForm({
          title: a.title,
          summary: a.summary,
          body: htmlToMarkdown(a.body),
          language: a.language,
          country: a.country_code,
          lng: a.lng,
          lat: a.lat,
          cover_image_id: a.cover_image_id,
          status: a.status,
        })
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoaded(true))
  }, [id])

  // Leaving with unsaved changes: ask first
  usePreventRemove(dirty, ({ data }) => {
    confirm('Leave without saving?', 'Your changes to this article will be lost.', 'Leave').then((ok) => ok && navigation.dispatch(data.action))
  })

  const set = <K extends keyof ArticleInput>(key: K, value: ArticleInput[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    setDirty(true)
    setMessage('')
  }

  const setPlace = (lng: number | null, lat: number | null) => {
    setForm((f) => ({ ...f, lng, lat }))
    setDirty(true)
  }

  async function save(status: ArticleStatus) {
    setError('')
    setMessage('')
    if (!form.title.trim()) return setError('Write a title')
    if (!form.body.trim()) return setError('Write the article text')
    setBusy(true)
    try {
      const input = { ...form, status, body: markdownToHtml(form.body) }
      const saved = article ? await updateArticle(article.id, input) : await createArticle(input)
      setArticle(saved)
      setForm({ ...form, status })
      setDirty(false)
      setMessage(status === 'published' ? 'Saved. The article is on the site and in the app.' : 'Saved as a draft.')
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function upload(): Promise<number | null> {
    const picture = await pickPicture()
    if (!picture) return null
    setUploading(true)
    setError('')
    try {
      return await uploadArticleImage(picture)
    } catch (err) {
      setError(getErrorMessage(err))
      return null
    } finally {
      setUploading(false)
    }
  }

  async function insertPicture() {
    const imageId = await upload()
    if (!imageId) return
    const at = selection.current.start
    const before = form.body.slice(0, at).replace(/\s*$/, '')
    const after = form.body.slice(at).replace(/^\s*/, '')
    set('body', [before, `![](${articleImagePath(imageId)})`, after].filter(Boolean).join('\n\n'))
  }

  async function remove() {
    if (!article || !(await confirm('Delete this article?', `"${article.title}" — this can't be undone.`))) return
    try {
      await deleteArticle(article.id)
      setDirty(false)
      router.back()
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  if (!loaded) return <Loading />

  const rtl = form.language === 'ar'
  const align = { textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr' } as const
  const published = article?.status === 'published'

  return (
    <Screen>
      <Stack.Screen options={{ title: article ? 'Edit article' : 'New article' }} />
      <Muted>{published ? 'This article is on the site.' : article ? 'Draft: only admins can see it.' : 'Save it as a draft first, or publish it straight away.'}</Muted>

      <Segmented
        value={form.language}
        onChange={(l) => set('language', l)}
        options={[
          { value: 'ar', label: 'Arabic' },
          { value: 'en', label: 'English' },
        ]}
      />
      <Field label="Title" value={form.title} onChangeText={(v) => set('title', v)} maxLength={200} style={align} />
      <Field label="Summary (shown in the list of articles)" value={form.summary} onChangeText={(v) => set('summary', v)} maxLength={400} multiline style={align} />
      <CountryField label="Country (optional)" value={form.country ?? ''} onChange={(c) => set('country', c)} />
      {form.country ? <Button small kind="ghost" title="No country" onPress={() => set('country', null)} /> : null}
      <View style={{ gap: 6 }}>
        <Text style={ui.label}>Place for "Show on map" (optional)</Text>
        <LocationField
          value={form.lng !== null && form.lat !== null ? [form.lng, form.lat] : null}
          onChange={([lng, lat]) => setPlace(lng, lat)}
        />
        {form.lng !== null ? (
          <Button small kind="ghost" title="No place" onPress={() => setPlace(null, null)} />
        ) : null}
      </View>

      <View style={{ gap: 6 }}>
        <Text style={ui.label}>Cover picture</Text>
        {form.cover_image_id ? (
          <Row>
            <Image source={{ uri: absoluteUrl(articleImagePath(form.cover_image_id)) }} style={{ width: 140, height: 84, borderRadius: 8 }} contentFit="cover" />
            <Button small kind="ghost" title="Remove" onPress={() => set('cover_image_id', null)} />
          </Row>
        ) : (
          <Button
            small
            kind="ghost"
            title={uploading ? 'Uploading…' : 'Choose cover picture'}
            disabled={uploading}
            onPress={async () => {
              const imageId = await upload()
              if (imageId) set('cover_image_id', imageId)
            }}
          />
        )}
      </View>

      <Segmented
        value={mode}
        onChange={setMode}
        options={[
          { value: 'write', label: 'Write' },
          { value: 'preview', label: 'Preview' },
        ]}
      />
      {mode === 'preview' ? (
        <Card>{form.body.trim() ? <ArticleBody html={markdownToHtml(form.body)} rtl={rtl} /> : <Muted>Nothing to preview yet.</Muted>}</Card>
      ) : (
        <View style={{ gap: space.sm }}>
          <TextInput
            value={form.body}
            onChangeText={(v) => set('body', v)}
            onSelectionChange={(e) => (selection.current = e.nativeEvent.selection)}
            multiline
            placeholder="The article text"
            placeholderTextColor={colors.muted}
            style={[ui.input, { minHeight: 320, fontSize: 16, lineHeight: 24, textAlignVertical: 'top' }, align]}
          />
          <Button small kind="ghost" title={uploading ? 'Uploading…' : 'Insert picture'} disabled={uploading} onPress={insertPicture} />
          <Muted style={{ fontSize: 12 }}>
            Blank line = new paragraph · ## Heading · - point · **bold** · *italic* · __underline__ · [text](https://…) · {'>'} quote
          </Muted>
        </View>
      )}

      <ErrorText>{error}</ErrorText>
      <SuccessText>{message}</SuccessText>
      {published ? (
        <Row>
          <Button title="Unpublish" kind="ghost" style={{ flex: 1 }} disabled={busy || uploading} onPress={() => save('draft')} />
          <Button title="Save changes" style={{ flex: 1 }} busy={busy} disabled={uploading} onPress={() => save('published')} />
        </Row>
      ) : (
        <Row>
          <Button title="Save draft" kind="ghost" style={{ flex: 1 }} busy={busy} disabled={uploading} onPress={() => save('draft')} />
          <Button title="Publish" style={{ flex: 1 }} disabled={busy || uploading} onPress={() => save('published')} />
        </Row>
      )}
      {article && <Button title="Delete article" kind="danger" onPress={remove} />}
    </Screen>
  )
}
