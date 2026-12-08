// A base's own icon (a flag, a tank…) instead of its type's icon: choose a saved one or upload a small picture
import { useState } from 'react'
import { FlatList, Modal, Pressable, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Image } from 'expo-image'
import { pickPicture } from '../lib/pickFile'
import { fetchIcons, uploadIcon } from '../api/admin'
import { absoluteUrl, getErrorMessage } from '../api/client'
import { iconPath } from '../api/public'
import { Button, ErrorText, Row, Title, styles } from './ui'
import { colors, radius, space } from '../lib/theme'

export default function IconField({ value, onChange }: { value: number | null; onChange: (id: number | null) => void }) {
  const [open, setOpen] = useState(false)
  const [icons, setIcons] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function show() {
    setOpen(true)
    setError('')
    fetchIcons().then(setIcons).catch((err) => setError(getErrorMessage(err)))
  }

  async function upload() {
    const picture = await pickPicture()
    if (!picture) return
    setBusy(true)
    setError('')
    try {
      const id = await uploadIcon(picture)
      onChange(id)
      setOpen(false)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>Icon</Text>
      <Row>
        {value ? <Image source={{ uri: absoluteUrl(iconPath(value)) }} style={{ width: 32, height: 32 }} contentFit="contain" /> : null}
        <Text style={{ flex: 1, color: colors.text }}>{value ? 'Its own icon' : "The type's icon"}</Text>
        <Button small kind="ghost" title="Change" onPress={show} />
      </Row>

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, padding: space.lg, gap: space.md }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Title>Icon</Title>
            <Button small kind="ghost" title="Close" onPress={() => setOpen(false)} />
          </Row>
          <Row>
            <Button
              small
              kind="ghost"
              title="Use the type's icon"
              onPress={() => {
                onChange(null)
                setOpen(false)
              }}
            />
            <Button small title="Upload picture" busy={busy} onPress={upload} />
          </Row>
          <Text style={styles.hint}>PNG, JPEG, GIF or WEBP, at most 256 KB.</Text>
          <ErrorText>{error}</ErrorText>
          <FlatList
            data={icons}
            numColumns={5}
            keyExtractor={(id) => String(id)}
            columnWrapperStyle={{ gap: space.sm }}
            contentContainerStyle={{ gap: space.sm }}
            renderItem={({ item: id }) => (
              <Pressable
                onPress={() => {
                  onChange(id)
                  setOpen(false)
                }}
                style={{
                  flex: 1 / 5,
                  aspectRatio: 1,
                  padding: 8,
                  borderRadius: radius.md,
                  borderWidth: 1,
                  borderColor: id === value ? colors.text : colors.border,
                  backgroundColor: colors.card,
                }}
              >
                <Image source={{ uri: absoluteUrl(iconPath(id)) }} style={{ flex: 1 }} contentFit="contain" />
              </Pressable>
            )}
          />
        </SafeAreaView>
      </Modal>
    </View>
  )
}
