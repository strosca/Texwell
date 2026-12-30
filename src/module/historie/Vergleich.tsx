// Zwei Fassungen einer Datei nebeneinander, im schmalen Slot untereinander.
import { adresseFreigeben } from '../../gemeinsam/adresse'
import { syntaxHighlighting } from '@codemirror/language'
import { MergeView, unifiedMergeView } from '@codemirror/merge'
import { EditorState } from '@codemirror/state'
import { EditorView, lineNumbers } from '@codemirror/view'
import { useEffect, useRef, useState } from 'react'
import { aussehen, farben, latex } from '../editor/codemirror'

const NEBENEINANDER = 560
const MAX = 2 * 1024 * 1024
export type Fassung = { titel: string; inhalt: Uint8Array | null }

const alsText = (b: Uint8Array | null) => {
  if (!b) return ''
  if (b.length > MAX || b.includes(0)) return null
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/\r\n?/g, '\n') } catch { return null }
}
const BILD: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' }

/** `<img>` führt in SVG keine Skripte aus. */
function Bild({ inhalt, typ, name }: { inhalt: Uint8Array | null; typ: string; name: string }) {
  const [adresse, setAdresse] = useState('')
  useEffect(() => {
    if (!inhalt) return setAdresse('')
    const a = URL.createObjectURL(new Blob([inhalt as BlobPart], { type: typ }))
    setAdresse(a)
    return () => adresseFreigeben(a)
  }, [inhalt, typ])
  return <div className="bild">{adresse ? <img src={adresse} alt={name} /> : <span>nicht vorhanden</span>}</div>
}

function Text({ pfad, alt, neu, breit }: { pfad: string; alt: string; neu: string; breit: boolean }) {
  const ort = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const extensions = [
      lineNumbers(), EditorView.lineWrapping, EditorState.readOnly.of(true), syntaxHighlighting(farben), aussehen,
      EditorState.phrases.of({ '$ unchanged lines': '$ gleiche Zeilen' }),
      /\.(tex|sty|cls|ltx|def|tikz)$/i.test(pfad) ? latex : [],
    ]
    const collapseUnchanged = { margin: 3, minSize: 6 }
    const ansicht = breit
      ? new MergeView({ a: { doc: alt, extensions }, b: { doc: neu, extensions }, parent: ort.current!, collapseUnchanged, gutter: true })
      : new EditorView({ doc: neu, extensions: [...extensions, unifiedMergeView({ original: alt, mergeControls: false, collapseUnchanged })], parent: ort.current! })
    return () => ansicht.destroy()
  }, [pfad, alt, neu, breit])
  return <div ref={ort} className="text" />
}

export function Vergleich({ pfad, alt, neu }: { pfad: string; alt: Fassung; neu: Fassung }) {
  const ort = useRef<HTMLDivElement>(null)
  const [breit, setBreit] = useState(true)
  useEffect(() => {
    const waechter = new ResizeObserver(([e]) => { if (e.contentRect.width) setBreit(e.contentRect.width >= NEBENEINANDER) })
    waechter.observe(ort.current!)
    return () => waechter.disconnect()
  }, [])
  const typ = BILD[pfad.split('.').pop()!.toLowerCase()]
  const a = alsText(alt.inhalt), b = alsText(neu.inhalt)
  return (
    <div ref={ort} className={`vergleich ${breit ? 'breit' : ''}`} role="region" aria-label={`Vergleich ${pfad}`}>
      {(breit || typ) && <div className="fassungen"><span>{alt.titel}</span><span>{neu.titel}</span></div>}
      {typ
        ? <div className="bilder"><Bild inhalt={alt.inhalt} typ={typ} name={alt.titel} /><Bild inhalt={neu.inhalt} typ={typ} name={neu.titel} /></div>
        : a === null || b === null
          ? <p className="nichts">Diese Datei lässt sich nicht als Text vergleichen.</p>
          : <Text pfad={pfad} alt={a} neu={b} breit={breit} />}
    </div>
  )
}
