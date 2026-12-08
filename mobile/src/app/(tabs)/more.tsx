// Language, the About / Contact / Privacy pages, and the way in for the team
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Card, Muted, Screen, Segmented } from '../../components/ui'
import { useLang } from '../../lib/i18n'
import { useAuth } from '../../lib/auth'
import { colors, space } from '../../lib/theme'

export default function MoreScreen() {
  const { t, lang, setLang, rtl } = useLang()
  const { loggedIn } = useAuth()
  const align = { textAlign: rtl ? 'right' : 'left' } as const

  const link = (label: string, onPress: () => void) => (
    <Pressable key={label} style={({ pressed }) => [styles.link, pressed && { opacity: 0.7 }]} onPress={onPress} accessibilityRole="link">
      <Text style={[styles.linkText, align]}>{label}</Text>
    </Pressable>
  )

  return (
    <Screen>
      <Card>
        <Text style={[styles.label, align]}>{t.language}</Text>
        <Segmented
          value={lang}
          onChange={setLang}
          options={[
            { value: 'ar', label: 'عربي' },
            { value: 'en', label: 'English' },
          ]}
        />
      </Card>

      <Card style={{ paddingVertical: space.xs }}>
        {link(t.about, () => router.push({ pathname: '/info/[page]', params: { page: 'about' } }))}
        {link(t.contact, () => router.push({ pathname: '/info/[page]', params: { page: 'contact' } }))}
        {link(t.privacy, () => router.push({ pathname: '/info/[page]', params: { page: 'privacy' } }))}
      </Card>

      <Muted style={align}>{t.notSafety}</Muted>

      <View style={{ marginTop: space.xl, gap: space.xs }}>
        {link(loggedIn ? `${t.admin} ✓` : t.admin, () => router.push('/admin'))}
        <Muted style={[align, { fontSize: 12 }]}>{t.adminHint}</Muted>
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  label: { color: colors.muted, fontSize: 13 },
  link: { paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  linkText: { color: colors.text, fontSize: 16 },
})
