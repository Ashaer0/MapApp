// About, Contact, Privacy
import { Linking, Pressable, Text, View } from 'react-native'
import { Stack, useLocalSearchParams } from 'expo-router'
import { Screen } from '../../components/ui'
import { useLang } from '../../lib/i18n'
import { EMAIL, INFO, type InfoPage } from '../../lib/infoPages'
import { colors, radius, space } from '../../lib/theme'

export default function InfoScreen() {
  const { page } = useLocalSearchParams<{ page: string }>()
  const { lang, rtl } = useLang()
  const content = INFO[lang][(['about', 'contact', 'privacy'].includes(page) ? page : 'about') as InfoPage]
  const align = { textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr' } as const
  const p = { color: colors.text, fontSize: 16, lineHeight: 26 }

  return (
    <Screen>
      <Stack.Screen options={{ title: content.title }} />
      {content.showEmail && (
        <Pressable
          onPress={() => Linking.openURL(`mailto:${EMAIL}`)}
          accessibilityRole="link"
          style={{ padding: space.lg, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.brand }}
        >
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: '600', textAlign: 'center' }}>{EMAIL}</Text>
        </Pressable>
      )}
      {content.sections.map((s, i) => (
        <View key={i} style={{ gap: space.sm }}>
          {s.heading && <Text style={[{ color: colors.text, fontSize: 19, fontWeight: '700', marginTop: space.sm }, align]}>{s.heading}</Text>}
          {s.text?.map((line, j) => (
            <Text key={j} style={[p, align]}>
              {line}
            </Text>
          ))}
          {s.list?.map((item, j) => (
            <View key={j} style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: space.sm }}>
              <Text style={p}>•</Text>
              <Text style={[p, align, { flex: 1 }]}>{item}</Text>
            </View>
          ))}
        </View>
      ))}
    </Screen>
  )
}
