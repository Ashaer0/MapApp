import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { LangProvider } from '../lib/i18n'
import { DataProvider } from '../lib/data'
import { AuthProvider } from '../lib/auth'
import { colors } from '../lib/theme'

// The whole app: the visitor tabs, the article and info pages, and the admin screens on top
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <LangProvider>
        <AuthProvider>
          <DataProvider>
            <StatusBar style="light" />
            <Stack
              screenOptions={{
                headerStyle: { backgroundColor: colors.card },
                headerTintColor: colors.text,
                headerTitleStyle: { fontWeight: '600' },
                contentStyle: { backgroundColor: colors.bg },
              }}
            >
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="articles/[id]" options={{ title: '' }} />
              <Stack.Screen name="info/[page]" options={{ title: '' }} />
              <Stack.Screen name="admin" options={{ headerShown: false }} />
            </Stack>
          </DataProvider>
        </AuthProvider>
      </LangProvider>
    </SafeAreaProvider>
  )
}
