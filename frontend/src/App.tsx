import MapPage from './pages/MapPage'
import AdminPage from './pages/AdminPage'
import InfoPage, { type InfoPageName } from './pages/InfoPage'
import ArticlesPage from './pages/ArticlesPage'

// The simple pages for visitors: About, Contact, Privacy
const INFO_PAGES: string[] = ['/about', '/contact', '/privacy']

export default function App() {
  const path = window.location.pathname
  if (path === '/admin') return <AdminPage />
  if (INFO_PAGES.includes(path)) return <InfoPage page={path.slice(1) as InfoPageName} />
  // /articles = the list, /articles/12 = one article (a trailing slash is fine too)
  const article = path.match(/^\/articles(?:\/(\d+))?\/?$/)
  if (article) return <ArticlesPage id={article[1] ? Number(article[1]) : null} />
  return <MapPage />
}