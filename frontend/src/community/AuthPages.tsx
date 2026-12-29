import { useEffect, useRef, useState, type FormEvent } from 'react'
import { errorCode, errorText, forgotPassword, login, register, resendEmail, resetPassword, saveLogin, verifyEmail } from './api'
import { navigate, onLink } from './router'
import { OAuthButtons } from './Social'

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="cm-auth">
      <div className="cm-card">
        <h1>{title}</h1>
        {children}
      </div>
    </main>
  )
}

// "Send the email again" button, with a short wait between two clicks
function Resend({ email }: { email: string }) {
  const [state, setState] = useState<'idle' | 'sent' | 'error'>('idle')
  return (
    <p className="cm-muted">
      No email? Check the spam folder, or{' '}
      <button
        type="button"
        className="cm-link-btn"
        disabled={state === 'sent'}
        onClick={() =>
          resendEmail(email)
            .then(() => setState('sent'))
            .catch(() => setState('error'))
        }
      >
        {state === 'sent' ? 'sent again ✓' : 'send it again'}
      </button>
      {state === 'error' && ' — could not send, try again in a minute.'}
    </p>
  )
}

export function RegisterPage() {
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await register(email.trim(), username.trim(), password)
      setDone(true)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  if (done)
    return (
      <Card title="Check your email">
        <p>
          We sent a link to <strong>{email}</strong>. Click it to confirm your address, and you can start drawing.
        </p>
        <Resend email={email} />
      </Card>
    )

  return (
    <Card title="Join the map makers">
      <p className="cm-muted">Draw your own maps and share them with a link, or in the public gallery.</p>
      <OAuthButtons label="Sign up with" />
      <form onSubmit={submit} className="cm-form">
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required maxLength={254} />
        </label>
        <label>
          Username <span className="cm-muted">(in your profile link)</span>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            pattern="[A-Za-z0-9_]{3,30}"
            title="3 to 30 letters, numbers or _"
            autoComplete="username"
            required
            placeholder="map_maker"
          />
        </label>
        <label>
          Password <span className="cm-muted">(at least 8 characters)</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} maxLength={200} autoComplete="new-password" required />
        </label>
        {error && <p className="cm-error">{error}</p>}
        <button className="cm-btn cm-btn-primary cm-wide" disabled={busy}>
          {busy ? 'Creating…' : 'Create my account'}
        </button>
      </form>
      <p className="cm-muted">
        Already have an account?{' '}
        <a href="/community/login" onClick={onLink}>
          Log in
        </a>
      </p>
    </Card>
  )
}

export function LoginPage({ onLogin }: { onLogin: () => void }) {
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [unverified, setUnverified] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setUnverified(false)
    try {
      const r = await login(name.trim(), password)
      saveLogin(r.token, r.username)
      onLogin()
      const next = new URLSearchParams(window.location.search).get('next')
      navigate(next && (next.startsWith('/community') || /^\/m\/[A-Za-z0-9]+$/.test(next)) ? next : '/community/studio', true) // back to the page they came from (a shared map: to copy it)
    } catch (err) {
      setError(errorText(err))
      setUnverified(errorCode(err) === 'unverified')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Log in">
      <OAuthButtons label="Continue with" />
      <form onSubmit={submit} className="cm-form">
        <label>
          Email or username
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" required />
        </label>
        <label>
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </label>
        {error && <p className="cm-error">{error}</p>}
        {unverified && name.includes('@') && <Resend email={name.trim()} />}
        <button className="cm-btn cm-btn-primary cm-wide" disabled={busy}>
          {busy ? 'Logging in…' : 'Log in'}
        </button>
      </form>
      <p className="cm-muted">
        <a href="/community/forgot" onClick={onLink}>
          Forgot password?
        </a>{' '}
        ·{' '}
        <a href="/community/register" onClick={onLink}>
          Create an account
        </a>
      </p>
    </Card>
  )
}

// The link in the "confirm your email" email lands here
export function VerifyPage({ onLogin }: { onLogin: () => void }) {
  const [error, setError] = useState('')
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return // React runs effects twice in development: the link works only once
    started.current = true
    const token = new URLSearchParams(window.location.search).get('token') ?? ''
    verifyEmail(token)
      .then((r) => {
        saveLogin(r.token, r.username)
        onLogin()
        navigate('/community/studio?welcome=1', true)
      })
      .catch((err) => setError(errorText(err)))
  }, [onLogin])
  return (
    <Card title={error ? 'Link not valid' : 'Confirming…'}>
      {error ? (
        <>
          <p className="cm-error">{error}</p>
          <a className="cm-btn" href="/community/login" onClick={onLink}>
            Go to log in
          </a>
        </>
      ) : (
        <p className="cm-muted">One moment.</p>
      )}
    </Card>
  )
}

export function ForgotPage() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    try {
      await forgotPassword(email.trim())
      setSent(true)
    } catch (err) {
      setError(errorText(err))
    }
  }
  return (
    <Card title="Forgot password">
      {sent ? (
        <p>If an account uses {email}, we sent it a link to choose a new password. It works for 2 hours.</p>
      ) : (
        <form onSubmit={submit} className="cm-form">
          <label>
            Your email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </label>
          {error && <p className="cm-error">{error}</p>}
          <button className="cm-btn cm-btn-primary cm-wide">Send me a link</button>
        </form>
      )}
    </Card>
  )
}

export function ResetPage({ onLogin }: { onLogin: () => void }) {
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (password !== again) return setError('The two passwords are not the same')
    setBusy(true)
    setError('')
    try {
      const r = await resetPassword(new URLSearchParams(window.location.search).get('token') ?? '', password)
      saveLogin(r.token, r.username)
      onLogin()
      navigate('/community/studio', true)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card title="Choose a new password">
      <form onSubmit={submit} className="cm-form">
        <label>
          New password (at least 8 characters)
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} maxLength={200} autoComplete="new-password" required />
        </label>
        <label>
          Again
          <input type="password" value={again} onChange={(e) => setAgain(e.target.value)} minLength={8} maxLength={200} autoComplete="new-password" required />
        </label>
        {error && <p className="cm-error">{error}</p>}
        <button className="cm-btn cm-btn-primary cm-wide" disabled={busy}>
          Save and log in
        </button>
      </form>
    </Card>
  )
}

// Google / X send people back here (through the backend): /community/oauth#token=…&username=…  or  #linked=x  or  #error=…
export function OAuthPage({ onLogin }: { onLogin: () => void }) {
  const [params] = useState(() => new URLSearchParams(window.location.hash.slice(1)))
  const token = params.get('token')
  const username = params.get('username')
  const linked = params.get('linked')
  const error = params.get('error') || (!linked && !(token && username) ? 'Something went wrong. Try again.' : '')
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    window.history.replaceState(null, '', window.location.pathname) // the login leaves the address bar
    if (error) return
    if (linked) navigate(`/community/account?linked=${linked}`, true)
    else if (token && username) {
      saveLogin(token, username)
      onLogin()
      navigate(params.get('new') ? '/community/account?welcome=1' : '/community/studio', true)
    }
  }, [onLogin, params, error, linked, token, username])
  return (
    <Card title={error ? 'Could not log in' : 'Logging in…'}>
      {error ? (
        <>
          <p className="cm-error">{error}</p>
          <a className="cm-btn" href="/community/login" onClick={onLink}>
            Back to log in
          </a>
        </>
      ) : (
        <p className="cm-muted">One moment.</p>
      )}
    </Card>
  )
}
