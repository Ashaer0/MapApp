// The text of an article, written by the admin in simple Markdown (the same rules as the website):
//   ## heading   ### smaller heading   - bullet   1. numbered   > quote
//   **bold**   [a link](https://…)   ![caption](/api/articles/images/5)
// Everything becomes native Text / Image: nothing in an article can run code.
import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import * as WebBrowser from 'expo-web-browser'
import { absoluteUrl } from '../api/client'
import { colors, space } from '../lib/theme'

const SAFE_URL = /^(https?:\/\/|mailto:|\/)/i
const INLINE = /(\*\*[^*]+\*\*|!\[[^\]]*\]\([^)\s]+\)|\[[^\]]+\]\([^)\s]+\))/g
const PICTURE = /^!\[([^\]]*)\]\(([^)\s]+)\)$/

function inline(text: string, key: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    const k = `${key}-${i}`
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4)
      return (
        <Text key={k} style={{ fontWeight: '700' }}>
          {part.slice(2, -2)}
        </Text>
      )
    const img = part.match(PICTURE)
    if (img) return img[1] // a picture inside a sentence: its caption (pictures go on their own line)
    const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)
    if (link) {
      if (!SAFE_URL.test(link[2])) return link[1]
      return (
        <Text key={k} style={styles.link} onPress={() => WebBrowser.openBrowserAsync(absoluteUrl(link[2]))} accessibilityRole="link">
          {link[1]}
        </Text>
      )
    }
    return part
  })
}

export default function ArticleBody({ text, rtl }: { text: string; rtl: boolean }) {
  const align = { textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr' } as const
  const blocks = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => (/^\s*(#{1,3}\s|!\[[^\]]*\]\([^)\s]+\)\s*$)/.test(line) ? `\n${line}\n` : line))
    .join('\n')
    .split(/\n\s*\n/)

  const out: ReactNode[] = []
  blocks.forEach((block, b) => {
    const rows = block.split('\n').map((r) => r.trim()).filter(Boolean)
    if (rows.length === 0) return
    const key = `b${b}`
    const first = rows[0]

    const figure = rows.length === 1 && first.match(PICTURE)
    if (figure) {
      if (SAFE_URL.test(figure[2]))
        out.push(
          <View key={key} style={{ gap: 6 }}>
            <Image source={{ uri: absoluteUrl(figure[2]) }} style={styles.picture} contentFit="cover" accessibilityLabel={figure[1]} />
            {figure[1] ? <Text style={[styles.caption, align]}>{figure[1]}</Text> : null}
          </View>,
        )
      return
    }

    const heading = rows.length === 1 && first.match(/^(#{1,3})\s+(.*)$/)
    if (heading) {
      out.push(
        <Text key={key} style={[heading[1].length === 3 ? styles.h3 : styles.h2, align]} accessibilityRole="header">
          {inline(heading[2], key)}
        </Text>,
      )
      return
    }

    const bullets = rows.every((r) => /^[-*]\s+/.test(r))
    const numbers = rows.every((r) => /^\d+[.)]\s+/.test(r))
    if (bullets || numbers) {
      out.push(
        <View key={key} style={{ gap: 6 }}>
          {rows.map((r, i) => (
            <View key={i} style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: 8 }}>
              <Text style={styles.p}>{bullets ? '•' : `${i + 1}.`}</Text>
              <Text style={[styles.p, align, { flex: 1 }]}>{inline(r.replace(/^([-*]|\d+[.)])\s+/, ''), `${key}-${i}`)}</Text>
            </View>
          ))}
        </View>,
      )
      return
    }

    if (rows.every((r) => r.startsWith('>'))) {
      out.push(
        <View key={key} style={[styles.quote, rtl ? { borderRightWidth: 3 } : { borderLeftWidth: 3 }]}>
          <Text style={[styles.p, align, { color: colors.muted }]}>{inline(rows.map((r) => r.replace(/^>\s?/, '')).join('\n'), key)}</Text>
        </View>,
      )
      return
    }

    out.push(
      <Text key={key} style={[styles.p, align]}>
        {inline(rows.join('\n'), key)}
      </Text>,
    )
  })

  return <View style={{ gap: space.lg }}>{out}</View>
}

const styles = StyleSheet.create({
  p: { color: colors.text, fontSize: 17, lineHeight: 29 },
  h2: { color: colors.text, fontSize: 22, fontWeight: '700', marginTop: space.sm },
  h3: { color: colors.text, fontSize: 18, fontWeight: '700' },
  link: { color: '#ff7a85', textDecorationLine: 'underline' },
  quote: { borderColor: colors.brand, paddingHorizontal: space.md },
  picture: { width: '100%', aspectRatio: 16 / 10, borderRadius: 6, backgroundColor: colors.cardRaised },
  caption: { color: colors.muted, fontSize: 13 },
})
