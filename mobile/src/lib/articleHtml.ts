// The article text is saved by the backend as cleaned HTML with a few simple tags
// (p, br, h2, h3, strong/b, em/i, u, s, a, ul/ol/li, blockquote, img, hr — see backend/src/utils/articleHtml.ts).
// Here: read that HTML into a small tree (to show it with native components), and turn it into simple
// Markdown and back, so admins can write on the phone without an HTML editor.

export type HtmlNode = { type: 'text'; text: string } | { type: 'el'; tag: string; attrs: Record<string, string>; children: HtmlNode[] }

const VOID = new Set(['br', 'img', 'hr'])

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp|#39);/gi, (_, e: string) => {
    const k = e.toLowerCase()
    if (k === 'amp') return '&'
    if (k === 'lt') return '<'
    if (k === 'gt') return '>'
    if (k === 'quot') return '"'
    if (k === 'apos' || k === '#39') return "'"
    if (k === 'nbsp') return ' '
    const code = k.startsWith('#x') ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10)
    return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ''
  })
}

const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escapeAttr = (s: string) => escapeText(s).replace(/"/g, '&quot;')

// HTML → tree. Unknown tags keep their children; comments and broken pieces are dropped.
export function parseHtml(html: string): HtmlNode[] {
  const root: HtmlNode = { type: 'el', tag: 'root', attrs: {}, children: [] }
  const stack: Extract<HtmlNode, { type: 'el' }>[] = [root as Extract<HtmlNode, { type: 'el' }>]
  const re = /<!--[\s\S]*?-->|<\/?([a-zA-Z0-9]+)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>|([^<]+|<)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) {
    const top = stack[stack.length - 1]
    if (m[3] !== undefined) {
      top.children.push({ type: 'text', text: decodeEntities(m[3]) })
      continue
    }
    if (!m[1]) continue // a comment
    const tag = m[1].toLowerCase()
    if (m[0].startsWith('</')) {
      const at = stack.map((n) => n.tag).lastIndexOf(tag)
      if (at > 0) stack.length = at
      continue
    }
    const attrs: Record<string, string> = {}
    for (const a of (m[2] ?? '').matchAll(/([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
      attrs[a[1].toLowerCase()] = decodeEntities(a[2] ?? a[3] ?? a[4] ?? '')
    }
    const node = { type: 'el' as const, tag, attrs, children: [] as HtmlNode[] }
    top.children.push(node)
    if (!VOID.has(tag) && !m[0].endsWith('/>')) stack.push(node)
  }
  return root.type === 'el' ? root.children : []
}

// ---------- HTML → Markdown (to edit on the phone) ----------

function inlineMd(nodes: HtmlNode[]): string {
  return nodes
    .map((n) => {
      if (n.type === 'text') return n.text.replace(/\s+/g, ' ')
      const inner = inlineMd(n.children)
      switch (n.tag) {
        case 'strong':
        case 'b':
          return inner.trim() ? `**${inner}**` : inner
        case 'em':
        case 'i':
          return inner.trim() ? `*${inner}*` : inner
        case 'u':
          return inner.trim() ? `__${inner}__` : inner
        case 's':
          return inner.trim() ? `~~${inner}~~` : inner
        case 'a':
          return n.attrs.href ? `[${inner}](${n.attrs.href})` : inner
        case 'br':
          return '\n'
        case 'img':
          return n.attrs.src ? `\n\n![${n.attrs.alt ?? ''}](${n.attrs.src})\n\n` : ''
        default:
          return inner
      }
    })
    .join('')
}

function blocksMd(nodes: HtmlNode[]): string[] {
  const out: string[] = []
  let loose: HtmlNode[] = [] // text and inline tags that are not inside a block
  const flush = () => {
    const text = inlineMd(loose).trim()
    if (text) out.push(text)
    loose = []
  }
  for (const n of nodes) {
    if (n.type === 'text' || !['p', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'blockquote', 'hr', 'img', 'div'].includes(n.tag)) {
      loose.push(n)
      continue
    }
    flush()
    switch (n.tag) {
      case 'p':
      case 'div': {
        const text = inlineMd(n.children).trim()
        if (text) out.push(...text.split(/\n{2,}/).map((t) => t.trim()).filter(Boolean))
        break
      }
      case 'h1':
      case 'h2':
        out.push(`## ${inlineMd(n.children).trim()}`)
        break
      case 'h3':
      case 'h4':
        out.push(`### ${inlineMd(n.children).trim()}`)
        break
      case 'ul':
      case 'ol': {
        const items = n.children.filter((c): c is Extract<HtmlNode, { type: 'el' }> => c.type === 'el' && c.tag === 'li')
        out.push(items.map((li, i) => `${n.tag === 'ol' ? `${i + 1}.` : '-'} ${inlineMd(li.children.flatMap((c) => (c.type === 'el' && c.tag === 'p' ? c.children : [c]))).trim().replace(/\n+/g, ' ')}`).join('\n'))
        break
      }
      case 'blockquote':
        out.push(
          blocksMd(n.children)
            .join('\n\n')
            .split('\n')
            .map((l) => `> ${l}`.trimEnd())
            .join('\n'),
        )
        break
      case 'hr':
        out.push('---')
        break
      case 'img':
        if (n.attrs.src) out.push(`![${n.attrs.alt ?? ''}](${n.attrs.src})`)
        break
    }
  }
  flush()
  return out
}

export function htmlToMarkdown(html: string): string {
  return blocksMd(parseHtml(html)).join('\n\n')
}

// ---------- Markdown → HTML (to save) ----------

const SAFE_URL = /^(https?:\/\/|mailto:)/i

function inlineHtml(text: string): string {
  // Links first (their text can hold bold etc.), then the marks. Everything else is escaped.
  const parts = text.split(/(\[[^\]]+\]\([^)\s]+\))/g)
  return parts
    .map((part) => {
      const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)
      if (link) {
        const inner = marks(escapeText(link[1]))
        return SAFE_URL.test(link[2]) ? `<a href="${escapeAttr(link[2])}">${inner}</a>` : inner
      }
      return marks(escapeText(part))
    })
    .join('')
    .replace(/\n/g, '<br>')
}

function marks(s: string): string {
  return s
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(.+?)__/g, '<u>$1</u>')
    .replace(/~~(.+?)~~/g, '<s>$1</s>')
    .replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\w)/g, '$1<em>$2</em>')
}

const PICTURE = /^!\[([^\]]*)\]\(([^)\s]+)\)$/

export function markdownToHtml(md: string): string {
  const blocks = md
    .replace(/\r\n?/g, '\n')
    .split('\n')
    // Headings, pictures and --- are blocks on their own even without blank lines around them
    .map((line) => (/^\s*(#{1,3}\s|---\s*$|!\[[^\]]*\]\([^)\s]+\)\s*$)/.test(line) ? `\n${line}\n` : line))
    .join('\n')
    .split(/\n\s*\n/)

  const out: string[] = []
  for (const block of blocks) {
    const rows = block.split('\n').map((r) => r.trim()).filter(Boolean)
    if (rows.length === 0) continue
    const first = rows[0]
    const picture = rows.length === 1 && first.match(PICTURE)
    if (picture) {
      out.push(`<img src="${escapeAttr(picture[2])}" alt="${escapeAttr(picture[1])}">`)
      continue
    }
    if (rows.length === 1 && /^---$/.test(first)) {
      out.push('<hr>')
      continue
    }
    const heading = rows.length === 1 && first.match(/^(#{1,3})\s+(.*)$/)
    if (heading) {
      const tag = heading[1].length === 3 ? 'h3' : 'h2'
      out.push(`<${tag}>${inlineHtml(heading[2])}</${tag}>`)
      continue
    }
    if (rows.every((r) => /^[-*]\s+/.test(r)) || rows.every((r) => /^\d+[.)]\s+/.test(r))) {
      const tag = /^\d/.test(first) ? 'ol' : 'ul'
      out.push(`<${tag}>${rows.map((r) => `<li>${inlineHtml(r.replace(/^([-*]|\d+[.)])\s+/, ''))}</li>`).join('')}</${tag}>`)
      continue
    }
    if (rows.every((r) => r.startsWith('>'))) {
      out.push(`<blockquote><p>${inlineHtml(rows.map((r) => r.replace(/^>\s?/, '')).join('\n'))}</p></blockquote>`)
      continue
    }
    out.push(`<p>${inlineHtml(rows.join('\n'))}</p>`)
  }
  return out.join('')
}
