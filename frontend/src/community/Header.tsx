import { loggedInAs, logout } from './api'
import { navigate, onLink } from './router'

// The top bar of every community page
export default function Header({ onChange }: { onChange?: () => void }) {
  const me = loggedInAs()
  return (
    <header className="cm-header">
      <a className="cm-brand" href="/community" onClick={onLink}>
        <span className="cm-logo" aria-hidden="true">◆</span> Map makers
      </a>
      <nav className="cm-nav">
        <a href="/community" onClick={onLink}>Gallery</a>
        <a href="/" className="cm-muted-link">Live map</a>
        {me ? (
          <>
            <a href="/community/studio" onClick={onLink}>My maps</a>
            <a className="cm-btn cm-btn-primary" href="/community/studio/new" onClick={onLink}>+ New map</a>
            <a href="/community/account" onClick={onLink} title="My account">@{me}</a>
            <button
              type="button"
              className="cm-link-btn"
              onClick={() => {
                logout()
                onChange?.()
                navigate('/community')
              }}
            >
              Log out
            </button>
          </>
        ) : (
          <>
            <a href="/community/login" onClick={onLink}>Log in</a>
            <a className="cm-btn cm-btn-primary" href="/community/register" onClick={onLink}>Sign up</a>
          </>
        )}
      </nav>
    </header>
  )
}
