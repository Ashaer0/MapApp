import { useEffect, useState } from 'react'
import LoginForm from '../components/LoginForm'
import EventList from '../components/EventList'
import { currentRole, hasRole, isUnauthorized, ROLE_KEY, TOKEN_KEY, type Role } from '../api/client'
import { fetchMe, type Me } from '../api/users'
import UsersAdmin from '../components/UsersAdmin'
import AccountPanel from '../components/AccountPanel'
import LocationsAdmin from '../components/Locationsadmin'
import LayerImport from '../components/LayerImport'
import WeaponsAdmin from '../components/WeaponsAdmin'
import NewsAdmin from '../components/Newsadmin'
import MapImport from '../components/MapImport'
import ArticlesAdmin from '../components/ArticlesAdmin'
import HistoryAdmin from '../components/HistoryAdmin'
import AdsAdmin from '../components/AdsAdmin'
import OrbatAdmin from '../components/OrbatAdmin'
import CommunityAdmin from '../components/CommunityAdmin'

type Tab = 'list' | 'bases' | 'frontlines' | 'import' | 'weapons' | 'news' | 'articles' | 'history' | 'orbat' | 'community' | 'ads' | 'users' | 'account'

// The tabs, in order, and the smallest role that may open each one (the backend checks the same)
const TABS: { tab: Tab; label: string; min: Role }[] = [
  { tab: 'list', label: 'Events', min: 'editor' },
  { tab: 'bases', label: 'Bases', min: 'editor' },
  { tab: 'frontlines', label: 'Frontlines', min: 'editor' },
  { tab: 'import', label: 'Import map', min: 'editor' },
  { tab: 'weapons', label: 'Weapons', min: 'editor' },
  { tab: 'news', label: 'News', min: 'writer' },
  { tab: 'articles', label: 'Articles', min: 'writer' },
  { tab: 'history', label: 'History', min: 'editor' },
  { tab: 'orbat', label: 'Forces', min: 'editor' },
  { tab: 'community', label: 'Community', min: 'editor' }, // map makers' maps and accounts: take down, switch off
  { tab: 'ads', label: 'Ads', min: 'admin' },
  { tab: 'users', label: 'Users', min: 'admin' },
]

// The admin page: shows the login form, or the tools the user's role allows once logged in.
export default function AdminPage() {
  // Keep the token after a page refresh
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY))
  const [role, setRole] = useState<Role | null>(() => currentRole())
  const [me, setMe] = useState<Me | null>(null)
  const [chosen, setChosen] = useState<Tab | null>(null)
  const [unverified, setUnverified] = useState(0) // events waiting for review: shown on the Events tab

  const tabs = TABS.filter((t) => hasRole(role, t.min))
  // The open tab: the one clicked if this role may see it, else the first one it may see
  const tab: Tab = chosen === 'account' || tabs.some((t) => t.tab === chosen) ? chosen! : (tabs[0]?.tab ?? 'account')

  function handleLogin(newToken: string, newRole: Role) {
    localStorage.setItem(TOKEN_KEY, newToken)
    localStorage.setItem(ROLE_KEY, newRole)
    setToken(newToken)
    setRole(newRole)
    setChosen(null)
  }

  function handleLogout() {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(ROLE_KEY)
    setToken(null)
    setRole(null)
    setMe(null)
  }

  // Who is logged in: asked again on each visit, so a role changed by an admin shows at once
  useEffect(() => {
    if (!token) return
    fetchMe()
      .then((m) => {
        setMe(m)
        setRole(m.role)
        localStorage.setItem(ROLE_KEY, m.role)
      })
      .catch((err) => {
        if (isUnauthorized(err)) handleLogout()
      })
  }, [token])

  if (!token) {
    return (
      <div className="admin-page">
        <main className="admin-content">
          <LoginForm onLogin={handleLogin} />
        </main>
      </div>
    )
  }

  return (
    <div className="admin-page">
      <header className="topbar">
        <div className="brand">
          Conflict Map
        </div>

        <nav className="tabs">
          {tabs.map((t) => (
            <button key={t.tab} className={tab === t.tab ? 'tab active' : 'tab'} onClick={() => setChosen(t.tab)}>
              {t.label}
              {t.tab === 'list' && unverified > 0 && <span className="tab-count">{unverified}</span>}
            </button>
          ))}
        </nav>

        <div className="topbar-links">
          <a href="/">View map</a>
          <button className={tab === 'account' ? 'btn btn-ghost active' : 'btn btn-ghost'} onClick={() => setChosen('account')} title="My account">
            {me?.username ?? 'My account'}
          </button>
          <button className="btn btn-ghost" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </header>

      <main className="admin-content">
        {tab === 'list' && <EventList onLoggedOut={handleLogout} onUnverifiedCount={setUnverified} />}
        {tab === 'bases' && <LocationsAdmin onLoggedOut={handleLogout} />}
        {tab === 'frontlines' && <LayerImport onLoggedOut={handleLogout} />}
        {tab === 'import' && <MapImport onLoggedOut={handleLogout} />}
        {tab === 'weapons' && <WeaponsAdmin onLoggedOut={handleLogout} />}
        {tab === 'news' && <NewsAdmin onLoggedOut={handleLogout} />}
        {tab === 'articles' && <ArticlesAdmin onLoggedOut={handleLogout} />}
        {tab === 'history' && <HistoryAdmin onLoggedOut={handleLogout} />}
        {tab === 'orbat' && <OrbatAdmin onLoggedOut={handleLogout} />}
        {tab === 'community' && <CommunityAdmin onLoggedOut={handleLogout} />}
        {tab === 'ads' && <AdsAdmin onLoggedOut={handleLogout} />}
        {tab === 'users' && <UsersAdmin meId={me?.id ?? null} onLoggedOut={handleLogout} />}
        {tab === 'account' && role && (
          <AccountPanel
            username={me?.username ?? ''}
            role={role}
            onNewToken={(t) => {
              localStorage.setItem(TOKEN_KEY, t)
              setToken(t)
            }}
            onLoggedOut={handleLogout}
          />
        )}
      </main>
    </div>
  )
}