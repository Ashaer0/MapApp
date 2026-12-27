import { useEffect, useState, type FormEvent } from "react";
import { getErrorMessage, isUnauthorized, type Role } from "../api/client";
import {
  createUser,
  deleteUser,
  endUserSessions,
  fetchUsers,
  resetUserPassword,
  updateUser,
  type User,
} from "../api/users";
import { ROLE_INFO } from "../api/roles";

interface Props {
  meId: number | null;
  onLoggedOut: () => void;
}

// The role cards in the form: what each role opens in the admin menu (the backend checks the same)
const ROLE_CARDS: { value: Role; short: string; opens: string[] }[] = [
  {
    value: "writer",
    short: "Writes for the site",
    opens: ["News", "Articles"],
  },
  {
    value: "editor",
    short: "Runs the map",
    opens: [
      "Everything a writer can",
      "Events and the review queue",
      "Bases, frontlines, forces, weapons",
      "History, map imports, community",
    ],
  },
  {
    value: "admin",
    short: "Runs the site",
    opens: ["Everything an editor can", "Ads", "Users and their roles"],
  },
];

const roleLabel = (r: Role) => ROLE_INFO.find((x) => x.value === r)?.label ?? r;

// A password that is easy to read out (no 0/O or 1/l), for an admin to hand to a new user
function randomPassword(): string {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return [...bytes].map((b) => chars[b % chars.length]).join("");
}

function when(iso: string | null): string {
  if (!iso) return "never";
  return new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Admin: the team's accounts. Add people, give them a role, switch them off, set a new password.
export default function UsersAdmin({ meId, onLoggedOut }: Props) {
  const [users, setUsers] = useState<User[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // The form: null = closed, 'new' = add a user, a number = edit that user
  const [editing, setEditing] = useState<"new" | number | null>(null);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<Role>("editor");
  const [disabled, setDisabled] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false); // the password was copied

  function fail(err: unknown, set: (m: string) => void) {
    if (isUnauthorized(err)) onLoggedOut();
    else set(getErrorMessage(err));
  }

  useEffect(() => {
    fetchUsers()
      .then((list) => {
        setUsers(list);
        setLoaded(true);
      })
      .catch((err) => fail(err, setError));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function reload() {
    setUsers(await fetchUsers());
  }

  function startAdd() {
    setEditing("new");
    setUsername("");
    setDisplayName("");
    setRole("editor");
    setDisabled(false);
    setPassword(randomPassword());
    setFormError(null);
    setMessage(null);
    setCopied(false);
  }

  function startEdit(u: User) {
    setEditing(u.id);
    setUsername(u.username);
    setDisplayName(u.display_name ?? "");
    setRole(u.role);
    setDisabled(u.disabled);
    setPassword("");
    setFormError(null);
    setMessage(null);
    setCopied(false);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      if (editing === "new") {
        const u = await createUser({
          username,
          password,
          role,
          display_name: displayName,
        });
        setMessage(
          `"${u.username}" added as ${roleLabel(u.role)}. Give them this password: ${password} (they can change it in My account).`,
        );
      } else if (editing !== null) {
        const u = await updateUser(editing, {
          role,
          display_name: displayName,
          disabled,
        });
        if (password) await resetUserPassword(editing, password);
        setMessage(
          `"${u.username}" saved.${password ? ` New password: ${password}` : ""}`,
        );
      }
      await reload();
      setEditing(null);
    } catch (err) {
      fail(err, setFormError);
    } finally {
      setBusy(false);
    }
  }

  async function handleLogoutEverywhere(u: User) {
    if (!window.confirm(`Log "${u.username}" out on every device?`)) return;
    try {
      await endUserSessions(u.id);
      setMessage(`"${u.username}" was logged out everywhere.`);
    } catch (err) {
      fail(err, setError);
    }
  }

  async function handleDelete(u: User) {
    if (
      !window.confirm(
        `Delete the account "${u.username}"?\n\nWhat they wrote stays on the site. To only stop them from logging in, switch the account off instead.`,
      )
    )
      return;
    try {
      await deleteUser(u.id);
      await reload();
      setMessage(`"${u.username}" deleted.`);
    } catch (err) {
      fail(err, setError);
    }
  }

  // ---------- The form: a window over the list ----------

  const isNew = editing === "new";
  const isMe = editing === meId;
  const taken =
    isNew &&
    username.trim() !== "" &&
    users.some(
      (u) => u.username.toLowerCase() === username.trim().toLowerCase(),
    );
  const nameOk = /^[A-Za-z0-9._-]{3,50}$/.test(username.trim());
  const pwScore = Math.min(
    4,
    Math.floor(password.length / 4) +
      (/[A-Z]/.test(password) && /[a-z]/.test(password) ? 1 : 0) +
      (/\d/.test(password) ? 1 : 0) -
      1,
  );
  const pwColor = ["#c8102e", "#e8590c", "#e8a10c", "#3f9a5f", "#1f7a4f"][
    Math.max(0, pwScore)
  ];
  const pwWord =
    password.length < 8
      ? "Too short: at least 8 characters"
      : ["Weak", "Weak", "Fair", "Good", "Strong"][Math.max(0, pwScore)];
  const who = displayName.trim() || username.trim() || "this user";
  const form =
    editing === null ? null : (
      <div
        className="amodal-back"
        onMouseDown={(e) =>
          e.target === e.currentTarget && !busy && setEditing(null)
        }
      >
        <form
          className="amodal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-form-title"
          onSubmit={handleSubmit}
          onKeyDown={(e) => e.key === "Escape" && !busy && setEditing(null)}
        >
          <div className="amodal-head">
            <div className="t">
              <h2 id="user-form-title">
                {isNew ? "Add a user" : `Edit "${username}"`}
              </h2>
              <p>
                {isNew
                  ? "They log in at /admin with the username and password below."
                  : "Change their role or name, set a new password, or switch the account off."}
              </p>
            </div>
            <button
              type="button"
              className="icon-btn"
              aria-label="Close"
              onClick={() => setEditing(null)}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>

          <div className="amodal-body">
            <div className="two">
              <label className="ev-field">
                <span className="row-between">
                  Username
                  {isNew && username.trim() !== "" && (
                    <span
                      className={`avail ${taken || !nameOk ? "bad" : "ok"}`}
                      aria-live="polite"
                    >
                      {taken
                        ? "✕ Already taken"
                        : !nameOk
                          ? "3–50 letters, numbers, . - _"
                          : "✓ Free"}
                    </span>
                  )}
                </span>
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
                  autoFocus={isNew}
                  aria-invalid={taken}
                />
                <span className="help">
                  {isNew
                    ? "To log in. It cannot be changed later."
                    : "It cannot be changed."}
                </span>
              </label>
              <label className="ev-field">
                <span>
                  Name on the site <span className="help">· optional</span>
                </span>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={100}
                  placeholder="Sara K."
                  dir="auto"
                />
                <span className="help">
                  Shown on what they write, instead of the username.
                </span>
              </label>
            </div>

            <div className="ev-field">
              Role
              <div className="role-cards" role="radiogroup" aria-label="Role">
                {ROLE_CARDS.map((r) => (
                  <button
                    key={r.value}
                    type="button"
                    role="radio"
                    aria-checked={role === r.value}
                    className="role-card"
                    disabled={isMe}
                    onClick={() => setRole(r.value)}
                  >
                    <strong>
                      <span className={`role-badge role-${r.value}`}>
                        {roleLabel(r.value)}
                      </span>
                    </strong>
                    <span
                      className="help"
                      style={{ fontSize: 12, color: "var(--muted)" }}
                    >
                      {r.short}
                    </span>
                    <ul>
                      {r.opens.map((o) => (
                        <li key={o}>{o}</li>
                      ))}
                    </ul>
                  </button>
                ))}
              </div>
              {isMe && (
                <span className="help">
                  You cannot change your own role. Another admin can.
                </span>
              )}
            </div>

            <div className="ev-field">
              <label htmlFor="user-pw">
                {isNew ? "First password" : "New password"}
              </label>
              <div className="ev-inline">
                <input
                  id="user-pw"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setCopied(false);
                  }}
                  minLength={8}
                  maxLength={200}
                  required={isNew}
                  autoComplete="new-password"
                  placeholder={
                    isNew ? "" : "Leave empty to keep the current one"
                  }
                  style={{
                    fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
                  }}
                />
                <button
                  type="button"
                  className="abtn"
                  onClick={() => {
                    setPassword(randomPassword());
                    setCopied(false);
                  }}
                >
                  New one
                </button>
                <button
                  type="button"
                  className="abtn"
                  disabled={!password}
                  onClick={() =>
                    navigator.clipboard?.writeText(password).then(
                      () => setCopied(true),
                      () => {},
                    )
                  }
                >
                  {copied ? "✓ Copied" : "Copy"}
                </button>
              </div>
              {password && (
                <>
                  <div className="pw-meter" aria-hidden="true">
                    <div
                      style={{
                        width: `${password.length < 8 ? 15 : ((pwScore + 1) / 5) * 100}%`,
                        background: password.length < 8 ? "#c8102e" : pwColor,
                      }}
                    />
                  </div>
                  <span className="help">{pwWord}</span>
                </>
              )}
              <span className="help">
                Give it to them privately; they can change it in My account.
                {!isNew && " A new password logs them out everywhere."}
              </span>
            </div>

            {!isNew && !isMe && (
              <label
                className="bulk-check"
                style={{
                  display: "flex",
                  gap: 8,
                  alignItems: "center",
                  fontSize: 14,
                }}
              >
                <input
                  type="checkbox"
                  checked={disabled}
                  onChange={(e) => setDisabled(e.target.checked)}
                />
                Switched off: cannot log in, and is logged out everywhere
              </label>
            )}

            {formError && (
              <p className="adm-note bad" role="alert" style={{ margin: 0 }}>
                {formError}
              </p>
            )}
          </div>

          <div className="amodal-foot">
            <button
              className="abtn"
              type="button"
              onClick={() => setEditing(null)}
            >
              Cancel
            </button>
            <button
              className="abtn primary"
              type="submit"
              disabled={
                busy || taken || (isNew && (!nameOk || password.length < 8))
              }
            >
              {busy
                ? "Saving…"
                : isNew
                  ? `Add ${who} as ${roleLabel(role)}`
                  : "Save changes"}
            </button>
          </div>
        </form>
      </div>
    );

  // ---------- The list ----------

  return (
    <div className="card wide">
      {form}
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
            <span className={`role-badge role-${r.value}`}>{r.label}</span>{" "}
            {r.can}
          </li>
        ))}
      </ul>

      {message && <p className="success">{message}</p>}
      {error && <p className="error">{error}</p>}

      {loaded && (
        <div className="base-table-wrap">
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
                <tr key={u.id} className={u.disabled ? "off" : ""}>
                  <td>
                    <div className="user-cell">
                      <span
                        className={`user-avatar role-${u.role}`}
                        aria-hidden="true"
                      >
                        {(u.display_name || u.username)
                          .slice(0, 1)
                          .toUpperCase()}
                      </span>
                      <span>
                        <strong>{u.username}</strong>
                        {u.id === meId && <span className="muted"> (you)</span>}
                        {u.display_name && (
                          <span className="user-sub" dir="auto">
                            {u.display_name}
                          </span>
                        )}
                      </span>
                    </div>
                  </td>
                  <td>
                    <span className={`role-badge role-${u.role}`}>
                      {roleLabel(u.role)}
                    </span>
                    {u.disabled && (
                      <span className="role-badge role-off">Off</span>
                    )}
                  </td>
                  <td className="muted">{when(u.last_login_at)}</td>
                  <td className="users-actions">
                    <button
                      type="button"
                      className="btn btn-small btn-ghost"
                      onClick={() => startEdit(u)}
                    >
                      Edit
                    </button>
                    {u.id !== meId && (
                      <>
                        <button
                          type="button"
                          className="btn btn-small btn-ghost"
                          onClick={() => handleLogoutEverywhere(u)}
                        >
                          Log out
                        </button>
                        <button
                          type="button"
                          className="btn btn-small btn-danger"
                          onClick={() => handleDelete(u)}
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
