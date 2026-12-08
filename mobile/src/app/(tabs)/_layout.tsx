import { Tabs } from 'expo-router'
import { Text, type ColorValue } from 'react-native'
import { useLang } from '../../lib/i18n'
import { colors } from '../../lib/theme'

// A simple glyph per tab (no icon font to download)
const icon = (glyph: string) =>
  function TabIcon({ color }: { color: ColorValue }) {
    return <Text style={{ color, fontSize: 18 }}>{glyph}</Text>
  }

export default function TabsLayout() {
  const { t } = useLang()
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.card },
        headerTintColor: colors.text,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.muted,
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t.map, headerShown: false, tabBarIcon: icon('◉') }} />
      <Tabs.Screen name="news" options={{ title: t.news, tabBarIcon: icon('☰') }} />
      <Tabs.Screen name="events" options={{ title: t.events, tabBarIcon: icon('✦') }} />
      <Tabs.Screen name="articles" options={{ title: t.articles, tabBarIcon: icon('✎') }} />
      <Tabs.Screen name="more" options={{ title: t.more, tabBarIcon: icon('⋯') }} />
    </Tabs>
  )
}
