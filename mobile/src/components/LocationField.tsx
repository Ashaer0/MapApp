import { Text, View } from 'react-native'
import { Button, Row, styles } from './ui'
import { pickLocation } from '../lib/pickLocation'
import { colors } from '../lib/theme'

// Where something is: shows the coordinates, "Pick on map" opens the full-screen map
export default function LocationField({ value, onChange }: { value: [number, number] | null; onChange: (p: [number, number]) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>Location</Text>
      <Row>
        <Text style={{ flex: 1, color: value ? colors.text : colors.muted, fontVariant: ['tabular-nums'] }}>
          {value ? `${value[1].toFixed(5)}, ${value[0].toFixed(5)}` : 'Not chosen yet'}
        </Text>
        <Button
          small
          kind="ghost"
          title={value ? 'Move on map' : 'Pick on map'}
          onPress={async () => {
            const p = await pickLocation(value)
            if (p) onChange(p)
          }}
        />
      </Row>
    </View>
  )
}
