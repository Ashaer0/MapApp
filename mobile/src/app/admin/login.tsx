import { useState } from 'react'
import { Button, Card, ErrorText, Field, Muted, Screen } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { getErrorMessage } from '../../api/client'

export default function LoginScreen() {
  const { login } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit() {
    setError('')
    setBusy(true)
    try {
      await login(username.trim(), password)
      // The admin layout now shows the dashboard
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <Card>
        <Muted>For the w3map team. Use the same account as the website's admin page.</Muted>
        <Field label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} textContentType="username" />
        <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry textContentType="password" onSubmitEditing={submit} />
        <ErrorText>{error}</ErrorText>
        <Button title="Log in" onPress={submit} busy={busy} disabled={!username || !password} />
      </Card>
    </Screen>
  )
}
