import { useEffect, useReducer } from 'react'
import { GlobalAds } from '../components/Ads'
import Header from './Header'
import { useLocation } from './router'
import { loggedInAs } from './api'
import { ForgotPage, LoginPage, OAuthPage, RegisterPage, ResetPage, VerifyPage } from './AuthPages'
import { AccountPage, GalleryPage, ProfilePage, StudioPage } from './ListPages'
import EditorPage from './EditorPage'
import ViewerPage from './ViewerPage'
import './community.css'

// The map makers community: /community…, /m/<link> (a shared map), /u/<username> (a profile)
export default function CommunityApp() {
  const loc = useLocation()
  const path = loc.split('?')[0].replace(/\/+$/, '') || '/'
  const [, refresh] = useReducer((n: number) => n + 1, 0) // the header changes after a log in / out

  // A share link opened on the site itself (when the backend is on the same address): go to the map
  const shareLink = path.match(/^\/s\/([A-Za-z0-9]+)$/)
  if (shareLink) window.history.replaceState(null, '', `/m/${shareLink[1]}`)
  const shared = (shareLink && [path, shareLink[1]]) || path.match(/^\/m\/([A-Za-z0-9]+)$/)
  const profile = path.match(/^\/u\/([A-Za-z0-9_]+)$/)
  const edit = path.match(/^\/community\/studio\/(new|\d+)$/)
  const needsLogin = path === '/community/studio' || path === '/community/account' || Boolean(edit)

  const ownTitle = Boolean(shared || profile) // those pages set the title themselves
  useEffect(() => {
    if (!ownTitle) document.title = 'Map makers — community maps'
  }, [path, ownTitle])

  // Pages for logged-in map makers only
  if (needsLogin && !loggedInAs()) {
    window.history.replaceState(null, '', `/community/login?next=${encodeURIComponent(path)}`)
    return (
      <>
        <Header onChange={refresh} />
        <LoginPage onLogin={refresh} />
      </>
    )
  }

  // Full-screen pages: the editor (no header, no ads) and a shared map (ads like the live map)
  if (edit) return <EditorPage key={edit[1]} id={edit[1] === 'new' ? null : Number(edit[1])} />
  if (shared)
    return (
      <>
        <GlobalAds />
        <ViewerPage slug={shared[1]} />
      </>
    )

  let page
  if (profile) page = <ProfilePage username={profile[1]} />
  else if (path === '/community/login') page = <LoginPage onLogin={refresh} />
  else if (path === '/community/register') page = <RegisterPage />
  else if (path === '/community/verify') page = <VerifyPage onLogin={refresh} />
  else if (path === '/community/forgot') page = <ForgotPage />
  else if (path === '/community/reset') page = <ResetPage onLogin={refresh} />
  else if (path === '/community/oauth') page = <OAuthPage onLogin={refresh} />
  else if (path === '/community/studio') page = <StudioPage />
  else if (path === '/community/account') page = <AccountPage />
  else page = <GalleryPage />

  return (
    <div className="cm-app">
      <GlobalAds />
      <Header onChange={refresh} />
      {page}
    </div>
  )
}
