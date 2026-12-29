// A tiny router for the community pages: changes the address without reloading the page.
import { useSyncExternalStore, type MouseEvent } from 'react'

export function navigate(path: string, replace = false) {
  if (replace) window.history.replaceState(null, '', path)
  else window.history.pushState(null, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
  window.scrollTo(0, 0)
}

function subscribe(onChange: () => void) {
  window.addEventListener('popstate', onChange)
  return () => window.removeEventListener('popstate', onChange)
}
const current = () => window.location.pathname + window.location.search

// The current address (path + query), updated on back / forward and navigate().
// useSyncExternalStore reads it again once it listens, so a navigate() from a child's first effect
// (which runs before this one starts listening) is not missed.
export function useLocation() {
  return useSyncExternalStore(subscribe, current)
}

// For <a href> links: a normal click stays in the page; Ctrl/⌘-click still opens a new tab
export function onLink(e: MouseEvent<HTMLAnchorElement>) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  navigate(e.currentTarget.getAttribute('href')!)
}
