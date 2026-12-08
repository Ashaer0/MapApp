// A full-screen map: tap where the event / base is, then "Use this spot"
import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { FeatureCollection } from 'geojson'
import ConflictMap from '../../map/ConflictMap'
import { Button, Row } from '../../components/ui'
import { useMapData } from '../../lib/data'
import { answerPick } from '../../lib/pickLocation'
import { colors, radius, space } from '../../lib/theme'

export default function PickLocationScreen() {
  const params = useLocalSearchParams<{ lng?: string; lat?: string }>()
  const insets = useSafeAreaInsets()
  const { locations, events, layers } = useMapData()
  const start: [number, number] | null = params.lng && params.lat ? [Number(params.lng), Number(params.lat)] : null
  const [point, setPoint] = useState<[number, number] | null>(start)

  // Leaving without choosing (back button / swipe) answers "nothing"
  useEffect(() => () => answerPick(null), [])

  const marker: FeatureCollection = {
    type: 'FeatureCollection',
    features: point
      ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: point }, properties: { kind: 'center', color: '#ffd400', name: '' } }]
      : [],
  }

  return (
    <View style={{ flex: 1 }}>
      <ConflictMap
        locations={locations}
        events={events}
        layers={layers}
        alerts={{ alerts: [], areas: [] }}
        placed={marker}
        pickMode
        onPress={(p) => setPoint(p)}
        initialCenter={start ?? undefined}
        initialZoom={start ? 9 : undefined}
      />
      <View style={[styles.bar, { bottom: insets.bottom + space.md }]}>
        <Text style={{ color: colors.text }}>
          {point ? `${point[1].toFixed(5)}, ${point[0].toFixed(5)}` : 'Tap the map where it is. Zoom in to be precise.'}
        </Text>
        <Row>
          <Button title="Cancel" kind="ghost" onPress={() => router.back()} style={{ flex: 1 }} />
          <Button
            title="Use this spot"
            disabled={!point}
            style={{ flex: 1 }}
            onPress={() => {
              answerPick(point)
              router.back()
            }}
          />
        </Row>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.overlay,
    borderWidth: 1,
    borderColor: colors.border,
  },
})
