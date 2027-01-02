// Eingabefeld für Claude: Text, Bilder und Dokumente, auch eingefügt oder hineingezogen.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Symbol } from '../../gemeinsam/Symbol'
import { anhaengen, type Anhang } from './anhang'
import { abschicken, unterbrechen, useClaude } from './chat'

export function Eingabe({ anhaenge, setAnhaenge, knopf }: { knopf?: React.ReactNode; anhaenge: Anhang[]; setAnhaenge: React.Dispatch<React.SetStateAction<Anhang[]>> }) {
  const { offen, laeuft, befehle } = useClaude()
  const [text, setText] = useState('')
  const [fehler, setFehler] = useState('')
  const [laedt, setLaedt] = useState(0)
  const [gewaehlt, setGewaehlt] = useState(0)
  const [zu, setZu] = useState(false)
  const feld = useRef<HTMLTextAreaElement>(null)
  const datei = useRef<HTMLInputElement>(null)

  useEffect(() => { if (offen) feld.current?.focus() }, [offen])
  useLayoutEffect(() => {
    const f = feld.current!
    f.style.height = 'auto'
    f.style.height = `${f.scrollHeight}px`
  }, [text])

  const dazu = async (dateien: File[]) => {
    setFehler('')
    setLaedt((n) => n + dateien.length)
    for (const d of dateien) {
      try {
        const neu = await anhaengen(d)
        setAnhaenge((a) => [...a, neu])
      } catch (e) {
        setFehler(String(e))
      }
      setLaedt((n) => n - 1)
    }
  }
  useEffect(() => {
    const gezogen = (e: Event) => void dazu((e as CustomEvent<File[]>).detail)
    addEventListener('claude-dateien', gezogen)
    return () => removeEventListener('claude-dateien', gezogen)
  }, [])

  const suche = /^\/(\S*)$/.exec(text)?.[1].toLowerCase()
  const treffer = suche === undefined || zu ? [] : [...befehle].filter((b) => b.name.toLowerCase().includes(suche))
    .sort((a, b) => Number(b.name.toLowerCase().startsWith(suche)) - Number(a.name.toLowerCase().startsWith(suche)) || a.name.localeCompare(b.name)).slice(0, 7)
  const nehmen = (name: string) => { setText(`/${name} `); feld.current?.focus() }
  const kannSenden = !laedt && !!(text.trim() || anhaenge.length)
  const los = () => {
    if (!kannSenden) return
    abschicken(text.trim(), anhaenge, () => { setText(''); setAnhaenge([]); setFehler('') })
  }
  const taste = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return
    if (treffer.length) {
      const n = treffer.length
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); return setGewaehlt((i) => (i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n) }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && treffer[gewaehlt]?.name !== suche)) { e.preventDefault(); return nehmen(treffer[gewaehlt]!.name) }
      if (e.key === 'Escape') { e.stopPropagation(); return setZu(true) }
    }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); los() }
  }
  return (
    <div className="eingabe">
      {treffer.length > 0 && (
        <div className="befehle" role="listbox" aria-label="Befehle">
          {treffer.map((b, i) => (
            <button key={b.name} role="option" aria-selected={i === gewaehlt} title={b.description} onClick={() => nehmen(b.name)}><b>/{b.name}</b><small>{b.description}</small></button>
          ))}
        </div>
      )}
      {(anhaenge.length > 0 || laedt > 0) && (
        <div className="anlagen">
          {anhaenge.map((a) => (
            <span key={a.id} className="anlage" title={a.name}>
              {a.bild ? <img src={a.bild} alt="" /> : <Symbol name="datei" />}<span>{a.name}</span>
              <button aria-label={`${a.name} entfernen`} onClick={() => setAnhaenge((alle) => alle.filter((x) => x.id !== a.id))}><Symbol name="zu" groesse={10} /></button>
            </span>
          ))}
          {laedt > 0 && <span className="anlage">lädt</span>}
        </div>
      )}
      {anhaenge.some((a) => a.unzensiert) && <div className="vorsicht">Bilder und PDFs kann Texwell nicht zensieren. Claude sieht alles, was darin steht.</div>}
      {fehler && <div className="falsch" role="alert">{fehler}</div>}
      <div className="reihe">
        <button className="knopf anhaengen" title="Bild oder Dokument anhängen" aria-label="Bild oder Dokument anhängen" onClick={() => datei.current!.click()}><Symbol name="klammer" /></button>
        <input ref={datei} type="file" multiple hidden onChange={(e) => { void dazu([...(e.target.files ?? [])]); e.target.value = '' }} />
        <textarea ref={feld} rows={1} value={text} placeholder="Frag Claude" aria-label="Nachricht an Claude" onKeyDown={taste}
          onChange={(e) => { setText(e.target.value); setGewaehlt(0); setZu(false) }}
          onPaste={(e) => {
            const dateien = [...e.clipboardData.files]
            // Aus Word oder Excel kommen Text und Bild zugleich. Gemeint ist dann der Text.
            if (!dateien.length || e.clipboardData.getData('text/plain')) return
            e.preventDefault()
            void dazu(dateien)
          }} />
        {knopf}
        {laeuft && !kannSenden
          ? <button className="knopf rund" title="Antwort abbrechen" aria-label="Antwort abbrechen" onClick={unterbrechen}><Symbol name="stopp" /></button>
          : <button className="knopf rund" title="Senden (Eingabe)" aria-label="Senden" disabled={!kannSenden} onClick={los}><Symbol name="senden" /></button>}
      </div>
    </div>
  )
}
