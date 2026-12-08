import * as DocumentPicker from 'expo-document-picker'
import * as ImagePicker from 'expo-image-picker'
import type { PickedFile } from './types'

// A KML or KMZ file from the phone (Files app, Drive, downloads…). null = cancelled.
// Phones often don't know the KML types, so any file can be chosen and the name is checked.
export async function pickKmlFile(): Promise<PickedFile | 'wrong-type' | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false })
  if (result.canceled) return null
  const file = result.assets[0]
  if (!/\.(kml|kmz)$/i.test(file.name)) return 'wrong-type'
  return { uri: file.uri, name: file.name, mimeType: file.mimeType ?? 'application/octet-stream' }
}

// A picture from the photo library. null = cancelled.
export async function pickPicture(): Promise<PickedFile | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 })
  if (result.canceled) return null
  const a = result.assets[0]
  return { uri: a.uri, name: a.fileName ?? 'picture.jpg', mimeType: a.mimeType ?? 'image/jpeg' }
}
