import type { ReactNode } from 'react'
import { resolveImageSrc } from '../api/articles'

// Shows the text of an article. The admin writes it in simple Markdown:
//
//   ## A heading            ### A smaller heading
//   - a bullet point        1. a numbered point
//   > a quote
//   **bold**   [a link](https://…)   ![a caption](/api/articles/images/5)
//
// A blank line starts a new paragraph. Everything becomes React elements (no HTML from the text is ever
// put in the page), so an article can't add scripts to the site.

// Only these links and pictures are allowed: web addresses, email, and our own paths
const SAFE_URL = /^(https?:\/\/|mailto:|\/)/i

const INLINE = /(\*\*[^*]+\*\*|!\[[^\]]*\]\([^)\s]+\)|\[[^\]]+\]\([^)\s]+\))/g

function inline(text: string, key: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    const k = `${key}-${i}`
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={k}>{part.slice(2, -2)}</strong>

    const img = part.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/)
    if (img) return SAFE_URL.test(img[2]) ? <img key={k} src={resolveImageSrc(img[2])} alt={img[1]} loading="lazy" /> : img[1]

    const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)
    if (link) {
      if (!SAFE_URL.test(link[2])) return link[1]
      const external = /^https?:/i.test(link[2])
      return (
        <a key={k} href={link[2]} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
          {link[1]}
        </a>
      )
    }
    return part
  })
}

// One paragraph's lines, with a line break between them
function lines(list: string[], key: string): ReactNode[] {
  return list.flatMap((line, i) => (i === 0 ? inline(line, `${key}-${i}`) : [<br key={`${key}-br${i}`} />, ...inline(line, `${key}-${i}`)]))
}

export default function ArticleBody({ text }: { text: string }) {
  // A heading or a picture on its own line is its own block, even without blank lines around it
  const blocks = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => (/^\s*(#{1,3}\s|!\[[^\]]*\]\([^)\s]+\)\s*$)/.test(line) ? `\n${line}\n` : line))
    .join('\n')
    .split(/\n\s*\n/)
  const out: ReactNode[] = []

  blocks.forEach((block, b) => {
    const rows = block.split('\n').map((r) => r.trim()).filter(Boolean)
    if (rows.length === 0) return
    const key = `b${b}`
    const first = rows[0]

    // A picture on its own line: shown big, with its caption under it
    const figure = rows.length === 1 && first.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/)
    if (figure) {
      if (SAFE_URL.test(figure[2]))
        out.push(
          <figure key={key}>
            <img src={resolveImageSrc(figure[2])} alt={figure[1]} loading="lazy" />
            {figure[1] && <figcaption>{figure[1]}</figcaption>}
          </figure>,
        )
      return
    }

    // Headings: "#" and "##" are the same size (the page title is the only <h1>)
    const heading = first.match(/^(#{1,3})\s+(.*)$/)
    if (heading && rows.length === 1) {
      out.push(heading[1].length === 3 ? <h3 key={key}>{inline(heading[2], key)}</h3> : <h2 key={key}>{inline(heading[2], key)}</h2>)
      return
    }

    if (rows.every((r) => /^[-*]\s+/.test(r))) {
      out.push(
        <ul key={key}>
          {rows.map((r, i) => (
            <li key={i}>{inline(r.replace(/^[-*]\s+/, ''), `${key}-${i}`)}</li>
          ))}
        </ul>,
      )
      return
    }

    if (rows.every((r) => /^\d+[.)]\s+/.test(r))) {
      out.push(
        <ol key={key}>
          {rows.map((r, i) => (
            <li key={i}>{inline(r.replace(/^\d+[.)]\s+/, ''), `${key}-${i}`)}</li>
          ))}
        </ol>,
      )
      return
    }

    if (rows.every((r) => r.startsWith('>'))) {
      out.push(<blockquote key={key}>{lines(rows.map((r) => r.replace(/^>\s?/, '')), key)}</blockquote>)
      return
    }

    out.push(<p key={key}>{lines(rows, key)}</p>)
  })

  return <div className="article-body">{out}</div>
}
