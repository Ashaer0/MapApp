import { useEffect, useRef, useState } from 'react'
import { createArticle, deleteArticle, fetchAdminArticles, imagePath, imageUrl, updateArticle, uploadArticleImage } from '../api/articles'
import { getErrorMessage, isUnauthorized } from '../api/client'
import type { AdminArticle, ArticleInput, ArticleStatus } from '../types'
import ArticleBody from './ArticleBody'

interface Props {
  onLoggedOut: () => void
}

const EMPTY: ArticleInput = { title: '', summary: '', body: '', lang: 'ar', cover_image_id: null, status: 'draft' }

const formatDate = (d: string | null) =>
  d ? new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'

// The Articles tab: the team writes articles here. A draft is only seen by admins; "Publish" puts it on /articles.
export default function ArticlesAdmin({ onLoggedOut }: Props) {
  const [articles, setArticles] = useState<AdminArticle[]>([])
  const [loaded, setLoaded] = useState(false)
  const [editing, setEditing] = useState<AdminArticle | 'new' | null>(null) // null = the list
  const [editorKey, setEditorKey] = useState(0) // a new editor each time one is opened from the list (not after saving)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  function handleError(err: unknown) {
    if (isUnauthorized(err)) onLoggedOut()
    else setError(getErrorMessage(err))
  }

  useEffect(() => {
    fetchAdminArticles()
      .then((list) => {
        setArticles(list)
        setLoaded(true)
      })
      .catch(handleError)
  }, [])

  async function remove(a: AdminArticle) {
    if (!window.confirm(`Delete "${a.title}"? This can't be undone.`)) return
    setError('')
    setMessage('')
    try {
      await deleteArticle(a.id)
      setArticles((list) => list.filter((x) => x.id !== a.id))
      setMessage('Article deleted.')
    } catch (err) {
      handleError(err)
    }
  }

  function open(article: AdminArticle | 'new') {
    setEditing(article)
    setEditorKey((k) => k + 1)
    setMessage('')
    setError('')
  }

  function handleSaved(saved: AdminArticle, isNew: boolean) {
    setArticles((list) => (isNew ? [saved, ...list] : list.map((x) => (x.id === saved.id ? saved : x))))
    setEditing(saved) // stay in the editor (same key: the form and its "Saved" message stay), now on the saved article
  }

  if (editing) {
    return (
      <ArticleEditor
        key={editorKey}
        article={editing === 'new' ? null : editing}
        onSaved={handleSaved}
        onClose={() => {
          setEditing(null)
          setMessage('')
          setError('')
        }}
        onError={handleError}
      />
    )
  }

  return (
    <div className="card wide">
      <div className="list-header">
        <h2>Articles</h2>
        <button className="btn btn-small" onClick={() => open('new')}>
          New article
        </button>
      </div>
      <p className="hint">Articles written by the team. Drafts are only seen here; published articles are on the site at /articles.</p>

      {error && <p className="error">{error}</p>}
      {message && <p className="success">{message}</p>}

      {!loaded && !error && <p className="muted-line">Loading articles…</p>}
      {loaded && articles.length === 0 && <p className="muted-line">No articles yet. Click "New article" to write the first one.</p>}

      {articles.length > 0 && (
        <div className="base-table-wrap">
          <table className="base-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Published</th>
                <th className="col-actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              {articles.map((a) => (
                <tr key={a.id} className={a.status === 'draft' ? 'row-hidden' : undefined}>
                  <td>
                    <div dir="auto">{a.title}</div>
                    <div className="row-sub">
                      {a.status === 'draft' && <span className="pill-muted no-gap">Draft</span>}
                      {a.lang === 'ar' ? 'Arabic' : 'English'}
                    </div>
                  </td>
                  <td className="muted">{a.status === 'published' ? formatDate(a.published_at) : '—'}</td>
                  <td className="col-actions">
                    {a.status === 'published' && (
                      <a className="btn btn-small btn-ghost" href={`/articles/${a.id}`} target="_blank" rel="noreferrer">
                        View
                      </a>
                    )}
                    <button className="btn btn-small" onClick={() => open(a)}>
                      Edit
                    </button>
                    <button className="btn btn-small btn-danger" onClick={() => remove(a)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ---------- Writing one article ----------

interface EditorProps {
  article: AdminArticle | null // null = a new article
  onSaved: (saved: AdminArticle, isNew: boolean) => void
  onClose: () => void
  onError: (err: unknown) => void
}

function ArticleEditor({ article, onSaved, onClose, onError }: EditorProps) {
  const [form, setForm] = useState<ArticleInput>(() =>
    article
      ? {
          title: article.title,
          summary: article.summary,
          body: article.body,
          lang: article.lang,
          cover_image_id: article.cover_image_id,
          status: article.status,
        }
      : EMPTY,
  )
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [dirty, setDirty] = useState(false) // unsaved changes
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const bodyRef = useRef<HTMLTextAreaElement>(null)

  const dir = form.lang === 'ar' ? 'rtl' : 'ltr'
  const set = <K extends keyof ArticleInput>(key: K, value: ArticleInput[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    setDirty(true)
    setMessage('')
  }

  // Ask before leaving with unsaved changes (closing the tab, or "Back to the list")
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function close() {
    if (dirty && !window.confirm('Leave without saving your changes?')) return
    onClose()
  }

  async function save(status: ArticleStatus) {
    setError('')
    setMessage('')
    if (!form.title.trim()) return setError('Write a title')
    if (!form.body.trim()) return setError('Write the article text')
    setBusy(true)
    try {
      const input = { ...form, status }
      const saved = article ? await updateArticle(article.id, input) : await createArticle(input)
      setForm(input)
      setDirty(false)
      onSaved(saved, !article)
      setMessage(status === 'published' ? 'Saved. The article is on the site.' : 'Saved as a draft.')
    } catch (err) {
      if (isUnauthorized(err)) onError(err)
      else setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function upload(file: File | undefined): Promise<number | null> {
    if (!file) return null
    setError('')
    setUploading(true)
    try {
      return await uploadArticleImage(file)
    } catch (err) {
      if (isUnauthorized(err)) onError(err)
      else setError(getErrorMessage(err))
      return null
    } finally {
      setUploading(false)
    }
  }

  async function uploadCover(file: File | undefined) {
    const id = await upload(file)
    if (id) set('cover_image_id', id)
  }

  // Uploads a picture and puts it in the text where the cursor is, on its own line
  async function insertPicture(file: File | undefined) {
    const id = await upload(file)
    if (!id) return
    const el = bodyRef.current
    const at = el ? el.selectionStart : form.body.length
    const before = form.body.slice(0, at).replace(/\s*$/, '')
    const after = form.body.slice(at).replace(/^\s*/, '')
    const snippet = `![](${imagePath(id)})`
    set('body', [before, snippet, after].filter(Boolean).join('\n\n'))
  }

  const isPublished = article?.status === 'published'

  return (
    <div className="card wide article-editor">
      <div className="list-header">
        <h2>{article ? 'Edit article' : 'New article'}</h2>
        <button type="button" className="btn btn-small btn-ghost" onClick={close}>
          Back to the list
        </button>
      </div>

      {isPublished ? (
        <p className="hint">
          This article is on the site.{' '}
          <a href={`/articles/${article.id}`} target="_blank" rel="noreferrer">
            Open it
          </a>
        </p>
      ) : (
        <p className="hint">{article ? 'Draft: only admins can see it.' : 'Save it as a draft first, or publish it straight away.'}</p>
      )}

      <div className="row">
        <label>
          Language
          <select value={form.lang} onChange={(e) => set('lang', e.target.value as 'en' | 'ar')}>
            <option value="ar">Arabic</option>
            <option value="en">English</option>
          </select>
        </label>
      </div>

      <label>
        Title
        <input dir={dir} value={form.title} maxLength={300} onChange={(e) => set('title', e.target.value)} />
      </label>

      <label>
        Summary (one or two sentences, shown in the list of articles)
        <textarea dir={dir} rows={2} value={form.summary} maxLength={1000} onChange={(e) => set('summary', e.target.value)} />
      </label>

      <div className="article-cover-field">
        <span className="field-label">Cover picture</span>
        {form.cover_image_id ? (
          <div className="article-cover-preview">
            <img src={imageUrl(form.cover_image_id)} alt="" />
            <button type="button" className="btn btn-small btn-ghost" onClick={() => set('cover_image_id', null)}>
              Remove
            </button>
          </div>
        ) : (
          <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" disabled={uploading} onChange={(e) => uploadCover(e.target.files?.[0])} />
        )}
      </div>

      <div className="article-body-field">
        <div className="article-body-bar">
          <span className="field-label">Text</span>
          <div className="status-tabs" role="tablist" aria-label="Write or preview">
            <button type="button" role="tab" aria-selected={!preview} className={!preview ? 'status-tab active' : 'status-tab'} onClick={() => setPreview(false)}>
              Write
            </button>
            <button type="button" role="tab" aria-selected={preview} className={preview ? 'status-tab active' : 'status-tab'} onClick={() => setPreview(true)}>
              Preview
            </button>
          </div>
        </div>

        {preview ? (
          <div className="article-preview" dir={dir} lang={form.lang}>
            {form.body.trim() ? <ArticleBody text={form.body} /> : <p className="muted-line">Nothing to preview yet.</p>}
          </div>
        ) : (
          <>
            <textarea ref={bodyRef} dir={dir} rows={18} value={form.body} onChange={(e) => set('body', e.target.value)} className="article-textarea" />
            <div className="article-tools">
              <label className="btn btn-small btn-ghost file-btn">
                {uploading ? 'Uploading…' : 'Insert picture'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  disabled={uploading}
                  onChange={(e) => {
                    insertPicture(e.target.files?.[0])
                    e.target.value = '' // the same file can be picked again
                  }}
                />
              </label>
              <span className="hint">
                Blank line = new paragraph · <code>## Heading</code> · <code>- point</code> · <code>**bold**</code> ·{' '}
                <code>[text](https://…)</code> · <code>&gt; quote</code>
              </span>
            </div>
          </>
        )}
      </div>

      {error && <p className="error">{error}</p>}
      {message && <p className="success">{message}</p>}

      <div className="article-actions">
        {isPublished ? (
          <>
            <button className="btn btn-ghost" disabled={busy || uploading} onClick={() => save('draft')}>
              Unpublish
            </button>
            <button className="btn" disabled={busy || uploading} onClick={() => save('published')}>
              {busy ? 'Saving…' : 'Save changes'}
            </button>
          </>
        ) : (
          <>
            <button className="btn btn-ghost" disabled={busy || uploading} onClick={() => save('draft')}>
              {busy ? 'Saving…' : 'Save draft'}
            </button>
            <button className="btn" disabled={busy || uploading} onClick={() => save('published')}>
              Publish
            </button>
          </>
        )}
      </div>
    </div>
  )
}
