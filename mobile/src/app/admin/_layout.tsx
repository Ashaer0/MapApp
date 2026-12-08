// The team's screens. Logged out → only the login screen; logged in → everything else.
import { Stack } from 'expo-router'
import { useAuth } from '../../lib/auth'
import { Loading } from '../../components/ui'
import { colors } from '../../lib/theme'

export default function AdminLayout() {
  const { ready, loggedIn } = useAuth()
  if (!ready) return <Loading />

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.card },
        headerTintColor: colors.text,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Protected guard={!loggedIn}>
        <Stack.Screen name="login" options={{ title: 'Admin login' }} />
      </Stack.Protected>
      <Stack.Protected guard={loggedIn}>
        <Stack.Screen name="index" options={{ title: 'Admin' }} />
        <Stack.Screen name="events/index" options={{ title: 'Events' }} />
        <Stack.Screen name="events/[id]" options={{ title: 'Event' }} />
        <Stack.Screen name="bases/index" options={{ title: 'Bases' }} />
        <Stack.Screen name="bases/[id]" options={{ title: 'Base' }} />
        <Stack.Screen name="weapons/index" options={{ title: 'Weapons' }} />
        <Stack.Screen name="weapons/[id]" options={{ title: 'Weapon' }} />
        <Stack.Screen name="news" options={{ title: 'News' }} />
        <Stack.Screen name="articles/index" options={{ title: 'Articles' }} />
        <Stack.Screen name="articles/[id]" options={{ title: 'Article' }} />
        <Stack.Screen name="frontlines" options={{ title: 'Frontlines' }} />
        <Stack.Screen name="import" options={{ title: 'Import map' }} />
        <Stack.Screen name="pick-location" options={{ title: 'Pick the spot', presentation: 'fullScreenModal' }} />
      </Stack.Protected>
    </Stack>
  )
}
