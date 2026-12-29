// Zeigt Antworten von Claude. Aus dem Text entstehen React-Elemente, nie HTML: So kann keine Antwort Skripte einschleusen.
import { marked, type Token, type Tokens } from 'marked'
import { memo, useMemo, useState, type ReactNode } from 'react'
import { melden } from '../../gemeinsam/meldung'
import type { Eintrag } from '../../gemeinsam/rust'
import { springen } from '../editor/springen'
import { useProjekt } from '../projekt/projekt'
import { relativ } from './verlauf'

const gibt = (liste: Eintrag[], pfad: string): boolean => liste.some((e) => (e.kinder ? pfad.startsWith(`${e.pfad}/`) && gibt(e.kinder, pfad) : e.pfad === pfad))

/** `kapitel/a.tex:12` führt zur Datei, wenn es sie im Projekt gibt. */
function stelle(text: string): { pfad: string; zeile: number } | null {
  const { projekt, baum } = useProjekt.getState()
  const m = /^(.*?\.\w{1,5})(?:(?::|#L)(\d+)(?:-L?\d+)?)?$/.exec(text.trim())
  if (!m || !projekt) return null
  const pfad = relativ(m[1], projekt.pfad).replace(/^\.\//, '')
  return gibt(baum, pfad) ? { pfad, zeile: Number(m[2] ?? 1) } : null
}

function Verweis({ ziel, children }: { ziel: string; children: ReactNode }) {
  let adresse = ziel
  try { adresse = decodeURI(ziel) } catch { /* bleibt, wie sie ist */ }
  const s = stelle(adresse)
  if (s) return <button className="verweis" title={`${s.pfad} öffnen`} onClick={() => void springen(s.pfad, s.zeile).catch(melden)}>{children}</button>
  if (!/^https?:/i.test(ziel)) return <>{children}</>
  return <button className="verweis" title={`${ziel}\nKlick kopiert die Adresse`} onClick={() => void navigator.clipboard.writeText(ziel).then(() => melden('Adresse kopiert.'))}>{children}</button>
}

export function Kopieren({ text }: { text: string }) {
  const [fertig, setFertig] = useState(false)
  return <button className="knopf kopieren" onClick={() => void navigator.clipboard.writeText(text).then(() => { setFertig(true); setTimeout(() => setFertig(false), 1500) })}>{fertig ? 'Kopiert' : 'Kopieren'}</button>
}

const alle = (t?: Token[]): ReactNode => t?.map((x, i) => <Teil key={i} t={x} />)

function Teil({ t }: { t: Token }): ReactNode {
  switch (t.type) {
    case 'space': case 'def': return null
    case 'paragraph': return <p>{alle(t.tokens)}</p>
    case 'heading': return <h3>{alle(t.tokens)}</h3>
    case 'strong': return <strong>{alle(t.tokens)}</strong>
    case 'em': return <em>{alle(t.tokens)}</em>
    case 'del': return <del>{alle(t.tokens)}</del>
    case 'br': return <br />
    case 'hr': return <hr />
    case 'blockquote': return <blockquote>{alle(t.tokens)}</blockquote>
    case 'link': return <Verweis ziel={t.href}>{alle(t.tokens)}</Verweis>
    case 'image': return t.text
    case 'codespan': return stelle(t.text) ? <Verweis ziel={t.text}><code>{t.text}</code></Verweis> : <code>{t.text}</code>
    case 'code': return <div className="codeblock"><Kopieren text={t.text} /><pre><code>{t.text}</code></pre></div>
    case 'list': {
      const l = t as Tokens.List
      const punkte = l.items.map((p, i) => <li key={i}>{p.task && <input type="checkbox" checked={!!p.checked} readOnly />}{alle(p.tokens.filter((x) => x.type !== 'checkbox'))}</li>)
      return l.ordered ? <ol start={l.start || 1}>{punkte}</ol> : <ul>{punkte}</ul>
    }
    case 'table': {
      const b = t as Tokens.Table
      return (
        <div className="tabelle"><table>
          <thead><tr>{b.header.map((z, i) => <th key={i} style={{ textAlign: b.align[i] ?? undefined }}>{alle(z.tokens)}</th>)}</tr></thead>
          <tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((z, i) => <td key={i} style={{ textAlign: b.align[i] ?? undefined }}>{alle(z.tokens)}</td>)}</tr>)}</tbody>
        </table></div>
      )
    }
    case 'text': return 'tokens' in t && t.tokens ? alle(t.tokens) : t.text
    // Unter anderem HTML: als Text zeigen.
    default: return 'text' in t ? String(t.text) : t.raw
  }
}

export const Markdown = memo(({ text }: { text: string }) => {
  const teile = useMemo(() => marked.lexer(text), [text])
  return <div className="antwort">{alle(teile)}</div>
})
