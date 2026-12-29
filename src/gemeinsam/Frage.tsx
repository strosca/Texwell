// Eigene Dialoge statt der Browser-Dialoge: `await fragen({...})`.
import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'

type Frage = {
  titel: string
  text?: string
  ja: string
  /** Zweite Möglichkeit neben „ja“. */
  sonst?: { text: string; tun: () => Promise<unknown> }
  /** Mit Eingabefeld: Vorbelegung. */
  eingabe?: string
  /** Läuft bei „ja“. Ein Fehler hält den Dialog offen und wird angezeigt. */
  tun: (eingabe: string) => Promise<unknown>
}

const useFrage = create<{ frage: Frage | null }>(() => ({ frage: null }))
export const fragen = (frage: Frage) => useFrage.setState({ frage })

export function FrageDialog() {
  const frage = useFrage((s) => s.frage)
  return frage && <Dialog key={frage.titel + frage.eingabe} frage={frage} />
}

function Dialog({ frage }: { frage: Frage }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const feld = useRef<HTMLInputElement>(null)
  const [wert, setWert] = useState(frage.eingabe ?? '')
  const [fehler, setFehler] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  useEffect(() => {
    const vorher = document.activeElement as HTMLElement | null
    dialog.current!.showModal()
    const punkt = wert.lastIndexOf('.')
    feld.current?.focus()
    feld.current?.setSelectionRange(0, punkt > 0 ? punkt : wert.length)
    // Danach weiterarbeiten, wo man war, außer etwas anderes hat die Tastatur schon übernommen.
    return () => { if (document.activeElement === document.body) vorher?.focus({ preventScroll: true }) }
  }, [])
  // Nur die eigene Frage schließen: Während `tun` noch lief, kann schon die nächste gestellt sein.
  const schliessen = () => useFrage.setState((s) => (s.frage === frage ? { frage: null } : s))
  const los = async (tun = frage.tun) => {
    setLaeuft(true)
    try {
      await tun(wert.trim())
      schliessen()
    } catch (e) {
      setFehler(String(e))
      setLaeuft(false)
    }
  }
  return (
    <dialog ref={dialog} onClose={schliessen} aria-labelledby="frage-titel">
      <form onSubmit={(e) => { e.preventDefault(); void los() }}>
        <h2 id="frage-titel">{frage.titel}</h2>
        {frage.text && <p>{frage.text}</p>}
        {frage.eingabe !== undefined && (
          <input ref={feld} aria-label={frage.titel} value={wert} spellCheck={false} onChange={(e) => { setWert(e.target.value); setFehler('') }} />
        )}
        <div className="falsch" role="alert">{fehler}</div>
        <div className="knoepfe">
          <button type="button" className="knopf" onClick={schliessen}>Abbrechen</button>
          {frage.sonst && <button type="button" className="knopf zweit" disabled={laeuft} onClick={() => void los(frage.sonst!.tun)}>{frage.sonst.text}</button>}
          <button className="knopf haupt" disabled={laeuft || (frage.eingabe !== undefined && !wert.trim())}>{frage.ja}</button>
        </div>
      </form>
    </dialog>
  )
}
