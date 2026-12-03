import { useEffect, useState } from 'react'
import { fetchArticle, fetchArticles, imageUrl } from '../api/articles'
import type { Article, ArticleSummary } from '../types'
import ArticleBody from '../components/ArticleBody'

// The articles written by the team:
//   /articles          → the list (English page), /articles?lang=ar → the same list, Arabic page
//   /articles/12       → one article. Its page follows the article's own language.
// Same look as the About / Contact pages.

type Lang = 'en' | 'ar'

const TEXT = {
  en: {
    title: 'Articles',
    back: 'Back to the map',
    loading: 'Loading…',
    empty: 'No articles yet.',
    notFound: 'This article does not exist or is no longer published.',
    failed: 'Could not load. Please try again later.',
    all: 'All articles',
  },
  ar: {
    title: 'مقالات',
    back: 'العودة إلى الخريطة',
    loading: 'جارٍ التحميل…',
    empty: 'لا توجد مقالات بعد.',
    notFound: 'هذا المقال غير موجود أو لم يعد منشورًا.',
    failed: 'تعذّر التحميل. حاول مرة أخرى لاحقًا.',
    all: 'كل المقالات',
  },
}

const listLink = (lang: Lang) => (lang === 'ar' ? '/articles?lang=ar' : '/articles')

function formatDate(d: string | null, lang: Lang) {
  if (!d) return ''
  return new Date(d).toLocaleDateString(lang === 'ar' ? 'ar' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

// Sets the page's description for Google and for link previews
function setDescription(text: string) {
  let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]')
  if (!meta) {
    meta = document.createElement('meta')
    meta.name = 'description'
    document.head.appendChild(meta)
  }
  meta.content = text
}

function Header({ lang, otherLangHref }: { lang: Lang; otherLangHref?: string }) {
  return (
    <header className="info-head">
      <a className="info-brand" href="/">
        w3map
      </a>
      <a className="info-back" href="/">
        {TEXT[lang].back}
      </a>
      {otherLangHref && (
        <a className="info-lang" href={otherLangHref} lang={lang === 'ar' ? 'en' : 'ar'}>
          {lang === 'ar' ? 'English' : 'عربي'}
        </a>
      )}
    </header>
  )
}

export default function ArticlesPage({ id }: { id: number | null }) {
  return id === null ? <ArticleList /> : <ArticleView id={id} />
}

function ArticleList() {
  const lang: Lang = new URLSearchParams(window.location.search).get('lang') === 'ar' ? 'ar' : 'en'
  const t = TEXT[lang]
  const [articles, setArticles] = useState<ArticleSummary[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    document.title = `${t.title} | w3map`
    document.documentElement.lang = lang
    fetchArticles()
      .then(setArticles)
      .catch(() => setFailed(true))
  }, [lang, t.title])

  return (
    <div className="info-page" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <Header lang={lang} otherLangHref={listLink(lang === 'ar' ? 'en' : 'ar')} />

      <main className="info-body">
        <h1>{t.title}</h1>
        {failed && <p>{t.failed}</p>}
        {!failed && articles === null && <p className="info-updated">{t.loading}</p>}
        {articles?.length === 0 && <p>{t.empty}</p>}

        {articles && articles.length > 0 && (
          <ul className="article-list">
            {articles.map((a) => (
              // Each card in its own language: an Arabic article reads right to left on the English page too
              <li key={a.id} dir={a.lang === 'ar' ? 'rtl' : 'ltr'} lang={a.lang}>
                <a href={`/articles/${a.id}`} className="article-card">
                  {a.cover_image_id && <img src={imageUrl(a.cover_image_id)} alt="" loading="lazy" />}
                  <div>
                    <h2>{a.title}</h2>
                    {a.summary && <p>{a.summary}</p>}
                    <time dateTime={a.published_at ?? undefined}>{formatDate(a.published_at, a.lang)}</time>
                  </div>
                </a>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  )
}

function ArticleView({ id }: { id: number }) {
  const [article, setArticle] = useState<Article | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'missing' | 'failed'>('loading')

  useEffect(() => {
    fetchArticle(id)
      .then((a) => {
        setArticle(a)
        setState('ok')
        document.title = `${a.title} | w3map`
        document.documentElement.lang = a.lang
        if (a.summary) setDescription(a.summary)
      })
      .catch((err) => setState(err?.response?.status === 404 || err?.response?.status === 400 ? 'missing' : 'failed'))
  }, [id])

  // Before the article loads we don't know its language: Arabic if the visitor came from the Arabic pages
  const lang: Lang = article?.lang ?? (new URLSearchParams(window.location.search).get('lang') === 'ar' ? 'ar' : 'en')
  const t = TEXT[lang]

  return (
    <div className="info-page" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <Header lang={lang} />

      <main className="info-body article-page">
        <a className="article-back" href={listLink(lang)}>
          {t.all}
        </a>

        {state === 'loading' && <p className="info-updated">{t.loading}</p>}
        {state === 'missing' && <p>{t.notFound}</p>}
        {state === 'failed' && <p>{t.failed}</p>}

        {article && (
          <article>
            <h1>{article.title}</h1>
            <p className="info-updated">
              <time dateTime={article.published_at ?? undefined}>{formatDate(article.published_at, article.lang)}</time>
            </p>
            {article.cover_image_id && <img className="article-cover" src={imageUrl(article.cover_image_id)} alt="" />}
            <ArticleBody text={article.body} />
          </article>
        )}
      </main>
    </div>
  )
}
