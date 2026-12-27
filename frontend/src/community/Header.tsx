import { loggedInAs, logout } from './api'
import { navigate, onLink } from './router'
import SiteHeader from '../components/SiteHeader'

// The top bar of every community page: the site's header, with the map makers' own buttons on the right
export default function Header({ onChange }: { onChange?: () => void }) {
  const me = loggedInAs()
  const logOut = () => {
    logout()
    onChange?.()
    navigate('/community')
  }
  return (
    <SiteHeader
      section={{ label: 'Map makers', href: '/community', onClick: onLink }}
      menu={
        me ? (
          <>
            <a className="sh-link" href="/community/account" onClick={onLink}>
              My account (@{me})
            </a>
            <button type="button" className="sh-link" onClick={logOut}>
              Log out
            </button>
          </>
        ) : undefined
      }
    >
      <nav className="cm-nav" aria-label="Map makers">
        <a href="/community" onClick={onLink}>Gallery</a>
        {me ? (
          <>
            <a href="/community/studio" onClick={onLink}>My maps</a>
            <a className="cm-btn cm-btn-primary" href="/community/studio/new" onClick={onLink}>+ New map</a>
            <a href="/community/account" onClick={onLink} title="My account">@{me}</a>
            <button
              type="button"
              className="cm-link-btn"
              onClick={logOut}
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
    </SiteHeader>
  )
}
