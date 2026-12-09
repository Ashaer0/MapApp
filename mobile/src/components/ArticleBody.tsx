// The text of an article (cleaned HTML from the backend) shown with native Text / Image.
// Only the simple tags the website's editor makes are understood; nothing in an article can run code.
import type { ReactNode } from 'react'
import { StyleSheet, Text, View, type TextStyle } from 'react-native'
import { Image } from 'expo-image'
import * as WebBrowser from 'expo-web-browser'
import { absoluteUrl } from '../api/client'
import { parseHtml, type HtmlNode } from '../lib/articleHtml'
import { colors, space } from '../lib/theme'

const SAFE_URL = /^(https?:\/\/|mailto:)/i
const PICTURE_SRC = /^\/api\/articles\/images\/\d+$/
const BLOCKS = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'blockquote', 'hr', 'img'])

type El = Extract<HtmlNode, { type: 'el' }>

function inline(nodes: HtmlNode[], key: string): ReactNode[] {
  return nodes.map((n, i) => {
    const k = `${key}-${i}`
    if (n.type === 'text') return n.text.replace(/\s+/g, ' ')
    const kids = inline(n.children, k)
    const style: TextStyle | null =
      n.tag === 'strong' || n.tag === 'b'
        ? { fontWeight: '700' }
        : n.tag === 'em' || n.tag === 'i'
          ? { fontStyle: 'italic' }
          : n.tag === 'u'
            ? { textDecorationLine: 'underline' }
            : n.tag === 's'
              ? { textDecorationLine: 'line-through' }
              : null
    if (style)
      return (
        <Text key={k} style={style}>
          {kids}
        </Text>
      )
    if (n.tag === 'br') return '\n'
    if (n.tag === 'a') {
      const href = n.attrs.href ?? ''
      if (!SAFE_URL.test(href)) return <Text key={k}>{kids}</Text>
      return (
        <Text key={k} style={styles.link} onPress={() => WebBrowser.openBrowserAsync(href)} accessibilityRole="link">
          {kids}
        </Text>
      )
    }
    if (n.tag === 'img') return null // pictures inside a sentence are pulled out as their own block (see split below)
    return <Text key={k}>{kids}</Text>
  })
}

// A paragraph can hold a picture (the web editor puts them inside <p>): split it around the pictures
function splitAroundPictures(nodes: HtmlNode[]): (HtmlNode[] | El)[] {
  const out: (HtmlNode[] | El)[] = [[]]
  for (const n of nodes) {
    if (n.type === 'el' && n.tag === 'img') out.push(n, [])
    else (out[out.length - 1] as HtmlNode[]).push(n)
  }
  return out
}

const isBlank = (nodes: HtmlNode[]) => nodes.every((n) => (n.type === 'text' ? !n.text.trim() : n.tag === 'br'))

export default function ArticleBody({ html, rtl }: { html: string; rtl: boolean }) {
  const align = { textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr' } as const

  function picture(n: El, key: string) {
    const src = n.attrs.src ?? ''
    if (!PICTURE_SRC.test(src)) return null
    return (
      <View key={key} style={{ gap: 6 }}>
        <Image source={{ uri: absoluteUrl(src) }} style={styles.picture} contentFit="contain" accessibilityLabel={n.attrs.alt} />
        {n.attrs.alt ? <Text style={[styles.caption, align]}>{n.attrs.alt}</Text> : null}
      </View>
    )
  }

  function paragraph(nodes: HtmlNode[], key: string, style: TextStyle[]) {
    return splitAroundPictures(nodes).map((part, i) =>
      Array.isArray(part) ? (
        isBlank(part) ? null : (
          <Text key={`${key}-${i}`} style={style}>
            {inline(part, `${key}-${i}`)}
          </Text>
        )
      ) : (
        picture(part, `${key}-${i}`)
      ),
    )
  }

  function blocks(nodes: HtmlNode[], key: string): ReactNode[] {
    const out: ReactNode[] = []
    let loose: HtmlNode[] = []
    const flush = () => {
      if (!isBlank(loose)) out.push(...paragraph(loose, `${key}-l${out.length}`, [styles.p, align]))
      loose = []
    }
    nodes.forEach((n, i) => {
      const k = `${key}-${i}`
      if (n.type === 'text' || !BLOCKS.has(n.tag)) return void loose.push(n)
      flush()
      switch (n.tag) {
        case 'p':
        case 'div':
          out.push(...paragraph(n.children, k, [styles.p, align]))
          break
        case 'h1':
        case 'h2':
        case 'h3':
        case 'h4':
          out.push(
            <Text key={k} style={[n.tag === 'h3' || n.tag === 'h4' ? styles.h3 : styles.h2, align]} accessibilityRole="header">
              {inline(n.children, k)}
            </Text>,
          )
          break
        case 'ul':
        case 'ol': {
          const items = n.children.filter((c): c is El => c.type === 'el' && c.tag === 'li')
          out.push(
            <View key={k} style={{ gap: 6 }}>
              {items.map((li, j) => (
                <View key={j} style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: 8 }}>
                  <Text style={styles.p}>{n.tag === 'ol' ? `${j + 1}.` : '•'}</Text>
                  <Text style={[styles.p, align, { flex: 1 }]}>
                    {inline(li.children.flatMap((c) => (c.type === 'el' && c.tag === 'p' ? c.children : [c])), `${k}-${j}`)}
                  </Text>
                </View>
              ))}
            </View>,
          )
          break
        }
        case 'blockquote':
          out.push(
            <View key={k} style={[styles.quote, rtl ? { borderRightWidth: 3 } : { borderLeftWidth: 3 }]}>
              {blocks(n.children, k)}
            </View>,
          )
          break
        case 'hr':
          out.push(<View key={k} style={styles.hr} />)
          break
        case 'img':
          out.push(picture(n, k))
          break
      }
    })
    flush()
    return out
  }

  return <View style={{ gap: space.lg }}>{blocks(parseHtml(html), 'b')}</View>
}

const styles = StyleSheet.create({
  p: { color: colors.text, fontSize: 17, lineHeight: 29 },
  h2: { color: colors.text, fontSize: 22, fontWeight: '700', marginTop: space.sm },
  h3: { color: colors.text, fontSize: 18, fontWeight: '700' },
  link: { color: '#ff7a85', textDecorationLine: 'underline' },
  quote: { borderColor: colors.brand, paddingHorizontal: space.md, gap: space.sm },
  hr: { height: 1, backgroundColor: colors.border, marginVertical: space.sm },
  picture: { width: '100%', aspectRatio: 16 / 10, borderRadius: 6, backgroundColor: colors.cardRaised },
  caption: { color: colors.muted, fontSize: 13 },
})
