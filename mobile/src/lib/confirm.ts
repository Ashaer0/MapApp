import { Alert } from 'react-native'

// "Delete this?" with Cancel / OK. Resolves true when the admin agrees.
export function confirm(title: string, message: string, okLabel = 'Delete'): Promise<boolean> {
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: okLabel, style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }),
  )
}
