import { useState, type FormEvent } from 'react'
import { getErrorMessage, isUnauthorized, type Role } from '../api/client'
import { changeMyPassword } from '../api/users'
import { ROLE_INFO } from '../api/roles'

interface Props {
  username: string
  role: Role
  onNewToken: (token: string) => void // the password changed: the old token stopped working
  onLoggedOut: () => void
}

// My account: who I am, what my role lets me do, and changing my password
export default function AccountPanel({ username, role, onNewToken, onLoggedOut }: Props) {
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setDone(false)
    if (password !== again) return setError('The two new passwords are not the same')
    setBusy(true)
    try {
      onNewToken(await changeMyPassword(current, password))
      setDone(true)
      setCurrent('')
      setPassword('')
      setAgain('')
    } catch (err) {
      if (isUnauthorized(err)) onLoggedOut()
      else setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const info = ROLE_INFO.find((r) => r.value === role)
  return (
    <form className="card narrow" onSubmit={handleSubmit}>
      <h2>My account</h2>
      <p>
        Logged in as <strong>{username}</strong> · <span className={`role-badge role-${role}`}>{info?.label ?? role}</span>
      </p>
      <p className="muted">{info?.can}</p>

      <h3>Change my password</h3>
      <label>
        Current password
        <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
      </label>
      <label>
        New password (at least 8 characters)
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} maxLength={200} autoComplete="new-password" required />
      </label>
      <label>
        New password again
        <input type="password" value={again} onChange={(e) => setAgain(e.target.value)} minLength={8} maxLength={200} autoComplete="new-password" required />
      </label>
      <p className="hint">Changing it logs you out on your other devices.</p>
      {error && <p className="error">{error}</p>}
      {done && <p className="success">Password changed.</p>}
      <button className="btn" type="submit" disabled={busy}>
        {busy ? 'Saving…' : 'Change password'}
      </button>
    </form>
  )
}
