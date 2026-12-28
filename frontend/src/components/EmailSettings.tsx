import { useEffect, useState, type FormEvent } from 'react'
import { getErrorMessage, isUnauthorized } from '../api/client'
import { fetchEmailSettings, removeEmailSettings, saveEmailSettings, sendTestEmail, type EmailSettings, type EmailSettingsInput } from '../api/settings'

interface Props {
  onLoggedOut: () => void
}

// Ready-made settings for common mail services: fill the server and port
const PRESETS = [
  { label: 'Hostinger', host: 'smtp.hostinger.com', port: 465 },
  { label: 'Gmail / Google Workspace', host: 'smtp.gmail.com', port: 465 },
  { label: 'Outlook / Microsoft 365', host: 'smtp.office365.com', port: 587 },
  { label: 'Zoho', host: 'smtp.zoho.com', port: 465 },
  { label: 'Amazon SES (Frankfurt)', host: 'email-smtp.eu-central-1.amazonaws.com', port: 587 },
  { label: 'Brevo', host: 'smtp-relay.brevo.com', port: 587 },
]

const SOURCE_TEXT: Record<EmailSettings['source'], { cls: string; text: string }> = {
  panel: { cls: 'success', text: 'Emails are sent with the settings below.' },
  server: { cls: 'hint', text: 'Emails are sent with the server variables (SMTP_HOST…). Saving here replaces them.' },
  none: { cls: 'error', text: 'Email is not set up: sign-up and "Forgot password" emails are not sent. Fill in the settings below.' },
}

// Site → Email: the mail server the site sends its emails with (confirm address, new password) for every user
export default function EmailSettingsPanel({ onLoggedOut }: Props) {
  const [saved, setSaved] = useState<EmailSettings | null>(null)
  const [host, setHost] = useState('')
  const [port, setPort] = useState('465')
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [fromName, setFromName] = useState('W3Map')
  const [fromEmail, setFromEmail] = useState('')
  const [siteUrl, setSiteUrl] = useState('')
  const [testTo, setTestTo] = useState('')
  const [busy, setBusy] = useState<'' | 'save' | 'test' | 'remove'>('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null)

  function show(s: EmailSettings) {
    setSaved(s)
    setHost(s.host)
    setPort(String(s.port))
    setUser(s.user)
    setPass('')
    setFromName(s.from_name)
    setFromEmail(s.from_email)
    setSiteUrl(s.site_url || window.location.origin)
  }

  function fail(err: unknown) {
    if (isUnauthorized(err)) onLoggedOut()
    else setError(getErrorMessage(err))
  }

  useEffect(() => {
    fetchEmailSettings().then(show).catch(fail)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const input = (): EmailSettingsInput => ({
    host: host.trim(),
    port: Number(port),
    user: user.trim(),
    pass: pass || undefined, // empty = keep the saved one
    from_name: fromName.trim(),
    from_email: fromEmail.trim(),
    site_url: siteUrl.trim(),
  })

  async function save(e: FormEvent) {
    e.preventDefault()
    setError('')
    setMessage('')
    setBusy('save')
    try {
      show(await saveEmailSettings(input()))
      setMessage('Saved. The next emails are sent with these settings.')
    } catch (err) {
      fail(err)
    } finally {
      setBusy('')
    }
  }

  async function test() {
    setTestResult(null)
    setBusy('test')
    try {
      await sendTestEmail(input(), testTo.trim())
      const unsaved = saved?.source !== 'panel' || pass
      setTestResult({ ok: true, text: `Test email sent to ${testTo.trim()}. Check the inbox (and the spam folder).${unsaved ? ' It worked: now press Save.' : ''}` })
    } catch (err) {
      if (isUnauthorized(err)) onLoggedOut()
      else setTestResult({ ok: false, text: getErrorMessage(err) })
    } finally {
      setBusy('')
    }
  }

  async function remove() {
    if (!window.confirm('Remove these email settings? The site goes back to the server variables, or sends no email.')) return
    setError('')
    setMessage('')
    setBusy('remove')
    try {
      show(await removeEmailSettings())
      setMessage('Removed.')
    } catch (err) {
      fail(err)
    } finally {
      setBusy('')
    }
  }

  function preset(label: string) {
    const p = PRESETS.find((x) => x.label === label)
    if (!p) return
    setHost(p.host)
    setPort(String(p.port))
  }

  // The "From" address is usually the login: fill it while it is empty
  function changeUser(value: string) {
    if (!fromEmail || fromEmail === user) setFromEmail(value.includes('@') ? value : '')
    setUser(value)
  }

  if (!saved) return <div className="card narrow">{error ? <p className="error">{error}</p> : <p className="muted">Loading…</p>}</div>

  const status = SOURCE_TEXT[saved.source]
  const canTest = host.trim() && port && /\S+@\S+\.\S+/.test(testTo)

  return (
    <div className="stack">
      <form className="card narrow em-card" onSubmit={save}>
        <h2>Email</h2>
        <p className="muted">
          The mail server the site sends its emails with, for every user: confirming a new map maker's address and "Forgot password". Use any email account
          that has SMTP, e.g. one made in your hosting panel.
        </p>
        <p className={`em-status ${status.cls}`} role="status">
          {status.text}
          {saved.updated_at && saved.source === 'panel' && (
            <span className="muted">
              {' '}
              Last changed {new Date(saved.updated_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
              {saved.updated_by ? ` by ${saved.updated_by}` : ''}.
            </span>
          )}
        </p>

        <h3>Mail server</h3>
        <label>
          Fill in for
          <select value="" onChange={(e) => preset(e.target.value)}>
            <option value="">Choose a service… (or type below)</option>
            {PRESETS.map((p) => (
              <option key={p.label}>{p.label}</option>
            ))}
          </select>
        </label>
        <div className="row em-row">
          <label className="em-grow">
            SMTP server
            <input value={host} onChange={(e) => setHost(e.target.value)} placeholder="smtp.hostinger.com" required autoComplete="off" spellCheck={false} />
          </label>
          <label className="em-port">
            Port
            <select value={['465', '587', '25', '2525'].includes(port) ? port : 'other'} onChange={(e) => setPort(e.target.value === 'other' ? '' : e.target.value)}>
              <option value="465">465 (SSL)</option>
              <option value="587">587 (STARTTLS)</option>
              <option value="2525">2525</option>
              <option value="25">25</option>
              <option value="other">Other…</option>
            </select>
          </label>
          {!['465', '587', '25', '2525'].includes(port) && (
            <label className="em-port">
              Other port
              <input value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, ''))} inputMode="numeric" required />
            </label>
          )}
        </div>
        <label>
          Username <span className="muted">(usually the full email address)</span>
          <input value={user} onChange={(e) => changeUser(e.target.value)} placeholder="no-reply@w3map.net" autoComplete="off" spellCheck={false} />
        </label>
        <label>
          Password
          <span className="em-pass">
            <input
              type={showPass ? 'text' : 'password'}
              value={pass}
              onChange={(e) => setPass(e.target.value)}
              placeholder={saved.has_password && !saved.password_unreadable ? '•••••••• saved: leave empty to keep it' : 'The email account’s password'}
              autoComplete="new-password"
            />
            <button type="button" className="btn btn-small btn-ghost" onClick={() => setShowPass((v) => !v)}>
              {showPass ? 'Hide' : 'Show'}
            </button>
          </span>
        </label>
        {saved.password_unreadable && <p className="error">The saved password cannot be read anymore (the server's secret key changed): type it again and Save.</p>}
        <p className="hint">The password is stored encrypted and is never shown again. Gmail and Outlook need an "app password", not your normal one.</p>

        <h3>Sender</h3>
        <div className="row em-row">
          <label className="em-grow">
            From name
            <input value={fromName} onChange={(e) => setFromName(e.target.value)} placeholder="W3Map" maxLength={80} />
          </label>
          <label className="em-grow">
            From email
            <input type="email" value={fromEmail} onChange={(e) => setFromEmail(e.target.value)} placeholder="no-reply@w3map.net" spellCheck={false} />
          </label>
        </div>
        <p className="hint">Most mail servers only send from the account's own address: keep it the same as the username.</p>
        <label>
          Site address <span className="muted">(the links in the emails start with it)</span>
          <input value={siteUrl} onChange={(e) => setSiteUrl(e.target.value)} placeholder="https://w3map.net" required spellCheck={false} />
        </label>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {message && <p className="success">{message}</p>}

        <div className="row">
          <button className="btn" type="submit" disabled={busy !== ''}>
            {busy === 'save' ? 'Saving…' : 'Save'}
          </button>
          {saved.source === 'panel' && (
            <button className="btn btn-ghost" type="button" onClick={remove} disabled={busy !== ''}>
              Remove settings
            </button>
          )}
        </div>
      </form>

      <div className="card narrow em-card">
        <h3>Send a test email</h3>
        <p className="muted">Uses the settings in the form above, saved or not, and says what went wrong if the mail server refuses.</p>
        <div className="row em-row">
          <label className="em-grow">
            Send to
            <input type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="you@example.com" />
          </label>
          <button type="button" className="btn em-test" onClick={test} disabled={busy !== '' || !canTest}>
            {busy === 'test' ? 'Sending…' : 'Send test'}
          </button>
        </div>
        {testResult && (
          <p className={testResult.ok ? 'success' : 'error'} role={testResult.ok ? 'status' : 'alert'}>
            {testResult.text}
          </p>
        )}
      </div>
    </div>
  )
}
