// Confirmed events, newest first. Tapping one shows it on the map.
import { useState } from 'react'
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Muted } from '../../components/ui'
import { useMapData } from '../../lib/data'
import { useLang } from '../../lib/i18n'
import { dateTime } from '../../lib/format'
import { colors, space } from '../../lib/theme'

const MAX_SHOWN = 200

export default function EventsScreen() {
  const { t, lang } = useLang()
  const { events, reload, showOnMap, failed } = useMapData()
  const [refreshing, setRefreshing] = useState(false)
  const sorted = [...events].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)).slice(0, MAX_SHOWN)

  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: space.lg }}
      data={sorted}
      keyExtractor={(e) => String(e.id)}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.text}
          onRefresh={async () => {
            setRefreshing(true)
            await reload()
            setRefreshing(false)
          }}
        />
      }
      ListHeaderComponent={
        <View style={{ marginBottom: space.sm }}>
          {failed && <Text style={{ color: '#ff9b9e' }}>{t.loadFailed}</Text>}
          {sorted.length === 0 && !failed && <Muted>{t.noEvents}</Muted>}
        </View>
      }
      renderItem={({ item }) => (
        <Pressable
          style={({ pressed }) => [styles.item, pressed && { opacity: 0.7 }]}
          onPress={() => {
            showOnMap([item.lng, item.lat])
            router.navigate('/')
          }}
          accessibilityRole="button"
          accessibilityHint={t.showOnMap}
        >
          <Text style={styles.meta}>
            {dateTime(item.occurred_at, lang)}
            {item.location_name ? ` · ${item.location_name}` : ''}
          </Text>
          <Text style={styles.title}>{item.title}</Text>
          <View style={styles.type}>
            <View style={[styles.dot, { backgroundColor: item.color ?? '#c0262d' }]} />
            <Text style={styles.meta}>{item.type_name}</Text>
          </View>
        </Pressable>
      )}
    />
  )
}

const styles = StyleSheet.create({
  item: { paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border, gap: 4 },
  meta: { color: colors.muted, fontSize: 12 },
  title: { color: colors.text, fontSize: 16, lineHeight: 23, writingDirection: 'auto' },
  type: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
})
