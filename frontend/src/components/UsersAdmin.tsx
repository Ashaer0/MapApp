import { useEffect, useState, type FormEvent } from 'react'
import { getErrorMessage, isUnauthorized, type Role } from '../api/client'
import { createUser, deleteUser, endUserSessions, fetchUsers, resetUserPassword, updateUser, type User } from '../api/users'
import { ROLE_INFO } from '../api/roles'

interface Props {
  meId: number | null
  onLoggedOut: () => void
}

const roleLabel = (r: Role) => ROLE_INFO.find((x) => x.value === r)?.label ?? r

// A password that is easy to read out (no 0/O or 1/l), for an admin to hand to a new user
function randomPassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(14))
  return [...bytes].map((b) => chars[b % chars.length]).join('')
}

function when(iso: string | null): string {
  if (!iso) return 'never'
  return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

// Admin: the team's accounts. Add people, give them a role, switch them off, set a new password.
export default function UsersAdmin({ meId, onLoggedOut }: Props) {
  const [users, setUsers] = useState<User[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  // The form: null = closed, 'new' = add a user, a number = edit that user
  const [editing, setEditing] = useState<'new' | number | null>(null)
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [role, setRole] = useState<Role>('editor')
  const [disabled, setDisabled] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  function fail(err: unknown, set: (m: string) => void) {
    if (isUnauthorized(err)) onLoggedOut()
    else set(getErrorMessage(err))
  }

  useEffect(() => {
    fetchUsers()
      .then((list) => {
        setUsers(list)
        setLoaded(true)
      })
      .catch((err) => fail(err, setError))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function reload() {
    setUsers(await fetchUsers())
  }

  function startAdd() {
    setEditing('new')
    setUsername('')
    setDisplayName('')
    setRole('editor')
    setDisabled(false)
    setPassword(randomPassword())
    setFormError(null)
    setMessage(null)
  }

  function startEdit(u: User) {
    setEditing(u.id)
    setUsername(u.username)
    setDisplayName(u.display_name ?? '')
    setRole(u.role)
    setDisabled(u.disabled)
    setPassword('')
    setFormError(null)
    setMessage(null)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setFormError(null)
    try {
      if (editing === 'new') {
        const u = await createUser({ username, password, role, display_name: displayName })
        setMessage(`"${u.username}" added as ${roleLabel(u.role)}. Give them this password: ${password} (they can change it in My account).`)
      } else if (editing !== null) {
        const u = await updateUser(editing, { role, display_name: displayName, disabled })
        if (password) await resetUserPassword(editing, password)
        setMessage(`"${u.username}" saved.${password ? ` New password: ${password}` : ''}`)
      }
      await reload()
      setEditing(null)
    } catch (err) {
      fail(err, setFormError)
    } finally {
      setBusy(false)
    }
  }

  async function handleLogoutEverywhere(u: User) {
    if (!window.confirm(`Log "${u.username}" out on every device?`)) return
    try {
      await endUserSessions(u.id)
      setMessage(`"${u.username}" was logged out everywhere.`)
    } catch (err) {
      fail(err, setError)
    }
  }

  async function handleDelete(u: User) {
    if (!window.confirm(`Delete the account "${u.username}"?\n\nWhat they wrote stays on the site. To only stop them from logging in, switch the account off instead.`)) return
    try {
      await deleteUser(u.id)
      await reload()
      setMessage(`"${u.username}" deleted.`)
    } catch (err) {
      fail(err, setError)
    }
  }

  // ---------- The form ----------

  if (editing !== null) {
    const isNew = editing === 'new'
    const isMe = editing === meId
    return (
      <div className="stack">
        <div className="card back-row">
          <button type="button" className="btn btn-small btn-ghost" onClick={() => setEditing(null)}>
            ← Back to the users
          </button>
        </div>
        <form className="card" onSubmit={handleSubmit}>
          <h2>{isNew ? 'Add a user' : `Edit "${username}"`}</h2>

          <div className="row">
            <label>
              Username (to log in)
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                maxLength={50}
                pattern="[A-Za-z0-9._\-]{3,50}"
                title="3 to 50 letters, numbers, dots, dashes or underscores"
                placeholder="sara.k"
                required
                disabled={!isNew}
                autoComplete="off"
              />
            </label>
            <label>
              Name (optional)
              <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={100} placeholder="Sara K." dir="auto" />
            </label>
          </div>

          <fieldset className="role-choice" disabled={isMe}>
            <legend>Role</legend>
            {ROLE_INFO.map((r) => (
              <label key={r.value} className="role-option">
                <input type="radio" name="role" value={r.value} checked={role === r.value} onChange={() => setRole(r.value)} />
                <span>
                  <strong>{r.label}</strong>
                  <span className="muted"> — {r.can}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {isMe && <p className="hint">You cannot change your own role. Another admin can.</p>}

          <label>
            {isNew ? 'Password' : 'New password (leave empty to keep the current one)'}
            <div className="orbat-place-row">
              <input
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                maxLength={200}
                required={isNew}
                autoComplete="new-password"
              />
              <button type="button" className="btn btn-small btn-ghost" onClick={() => setPassword(randomPassword())}>
                Make one
              </button>
            </div>
          </label>
          <p className="hint">At least 8 characters. Give it to the user privately; they can change it in My account. A new password logs them out everywhere.</p>

          {!isNew && !isMe && (
            <label className="bulk-check">
              <input type="checkbox" checked={disabled} onChange={(e) => setDisabled(e.target.checked)} />
              Switched off (cannot log in; logged out everywhere)
            </label>
          )}

          {formError && <p className="error">{formError}</p>}
          <div className="row">
            <button className="btn" type="submit" disabled={busy}>
              {busy ? 'Saving…' : isNew ? 'Add user' : 'Save changes'}
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => setEditing(null)}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    )
  }

  // ---------- The list ----------

  return (
    <div className="card wide">
      <div className="list-header">
        <h2>Users ({users.filter((u) => !u.disabled).length} active)</h2>
        <div className="list-controls">
          <button className="btn btn-small" onClick={startAdd}>
            Add user
          </button>
        </div>
      </div>

      <ul className="role-legend">
        {ROLE_INFO.map((r) => (
          <li key={r.value}>
            <span className={`role-badge role-${r.value}`}>{r.label}</span> {r.can}
          </li>
        ))}
      </ul>

      {message && <p className="success">{message}</p>}
      {error && <p className="error">{error}</p>}

      {loaded && (
        <table className="base-table users-table">
          <thead>
            <tr>
              <th>User</th>
              <th>Role</th>
              <th>Last login</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className={u.disabled ? 'off' : ''}>
                <td>
                  <strong>{u.username}</strong>
                  {u.id === meId && <span className="muted"> (you)</span>}
                  {u.display_name && (
                    <div className="muted" dir="auto">
                      {u.display_name}
                    </div>
                  )}
                </td>
                <td>
                  <span className={`role-badge role-${u.role}`}>{roleLabel(u.role)}</span>
                  {u.disabled && <span className="role-badge role-off">Off</span>}
                </td>
                <td className="muted">{when(u.last_login_at)}</td>
                <td className="users-actions">
                  <button type="button" className="btn btn-small btn-ghost" onClick={() => startEdit(u)}>
                    Edit
                  </button>
                  {u.id !== meId && (
                    <>
                      <button type="button" className="btn btn-small btn-ghost" onClick={() => handleLogoutEverywhere(u)}>
                        Log out
                      </button>
                      <button type="button" className="btn btn-small btn-danger" onClick={() => handleDelete(u)}>
                        Delete
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
