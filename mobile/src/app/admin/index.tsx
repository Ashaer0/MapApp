// The admin's home: one row per tool, like the tabs of the website's admin page
import { useCallback, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { router, useFocusEffect, type Href } from 'expo-router'
import { Button, Card, Muted, Screen } from '../../components/ui'
import { fetchAdminEvents } from '../../api/admin'
import { useAuth } from '../../lib/auth'
import { colors, radius, space } from '../../lib/theme'

const TOOLS: { href: Href; title: string; hint: string }[] = [
  { href: '/admin/events', title: 'Events', hint: 'Review, confirm, add and edit strikes and other events' },
  { href: '/admin/bases', title: 'Bases', hint: 'Bases, airports, air defence sites on the map' },
  { href: '/admin/weapons', title: 'Weapons', hint: 'Weapons and air defence systems with their ranges' },
  { href: '/admin/news', title: 'News', hint: 'Hide news items that are not about the conflict' },
  { href: '/admin/articles', title: 'Articles', hint: 'Write and publish articles' },
  { href: '/admin/frontlines', title: 'Frontlines', hint: 'Upload KML layers, hide or delete versions' },
  { href: '/admin/import', title: 'Import map', hint: 'One KML / KMZ with bases, frontlines and strikes' },
]

export default function AdminHome() {
  const { logout } = useAuth()
  const [unverified, setUnverified] = useState<number | null>(null)

  // The number of events waiting for review, fresh each time this screen shows
  useFocusEffect(
    useCallback(() => {
      fetchAdminEvents('unverified')
        .then((list) => setUnverified(list.length))
        .catch(() => setUnverified(null))
    }, []),
  )

  return (
    <Screen>
      {TOOLS.map((tool) => (
        <Pressable
          key={tool.title}
          onPress={() => router.push(tool.href)}
          style={({ pressed }) => [styles.tool, pressed && { opacity: 0.75 }]}
          accessibilityRole="button"
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.title}>{tool.title}</Text>
            <Muted>{tool.hint}</Muted>
          </View>
          {tool.title === 'Events' && unverified ? (
            <View style={styles.badge}>
              <Text style={{ color: colors.onAccent, fontWeight: '700' }}>{unverified}</Text>
            </View>
          ) : null}
          <Text style={{ color: colors.muted, fontSize: 20 }}>›</Text>
        </Pressable>
      ))}
      <Card style={{ marginTop: space.lg }}>
        <Muted>The frontline drawing editor (draw shapes on the map) is only on the website. In the app, frontlines are uploaded as KML / KMZ files.</Muted>
      </Card>
      <Button title="Log out" kind="ghost" onPress={logout} />
    </Screen>
  )
}

const styles = StyleSheet.create({
  tool: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: { color: colors.text, fontSize: 17, fontWeight: '600' },
  badge: { minWidth: 26, height: 26, borderRadius: 13, backgroundColor: colors.warning, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
})
