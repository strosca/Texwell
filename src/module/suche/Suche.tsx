// Suche in allen Dateien des Projekts. Das Feld steht über dem Dateibaum, die Treffer an seiner Stelle.
import { useDeferredValue, useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { bereichZeigen, dateiOeffnen } from '../../app/anordnung'
import { melden } from '../../gemeinsam/meldung'
import type { Eintrag, Projekttext } from '../../gemeinsam/rust'
import { Symbol } from '../../gemeinsam/Symbol'
import { useDokumente } from '../editor/dokumente'
import { springen } from '../editor/springen'
import { useProjekt } from '../projekt/projekt'
import { texte } from '../projekt/texte'
import { ersetzenFragen } from './ersetzen'
import { HOECHSTENS, suchen, type Treffer } from './suchen'

const LEER = { wort: '', gross: false, regex: false }
export const useSuche = create(() => ({ ...LEER, ruf: 0 }))
/** Holt den Slot nach vorn und setzt den Cursor ins Feld. */
export function sucheZeigen() {
  bereichZeigen('dateien')
  useSuche.setState((s) => ({ ruf: s.ruf + 1 }))
}

export function Suchfeld() {
  const { wort, ruf } = useSuche()
  const feld = useRef<HTMLInputElement>(null)
  const zuletzt = useRef(ruf)
  useEffect(() => () => useSuche.setState(LEER), [])
  useEffect(() => {
    if (ruf === zuletzt.current) return
    zuletzt.current = ruf
    feld.current!.focus()
    feld.current!.select()
  }, [ruf])
  const setzen = (w: string) => useSuche.setState({ wort: w })
  return (
    <div className="suchzeile">
      <Symbol name="lupe" groesse={13} />
      <input ref={feld} aria-label="Im Projekt suchen" title="In allen Dateien suchen (Strg+Umschalt+F)" placeholder="In Dateien suchen" value={wort} spellCheck={false} onChange={(e) => setzen(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setzen('')} />
      {wort && <button className="knopf" aria-label="Suche leeren" title="Zurück zum Dateibaum (Esc)" onClick={() => setzen('')}><Symbol name="zu" groesse={11} /></button>}
    </div>
  )
}

const dateinamen = (liste: Eintrag[], wort: string): string[] => liste.flatMap((e) => (e.kinder ? dateinamen(e.kinder, wort) : e.name.toLowerCase().includes(wort) ? [e.pfad] : []))

/** Kurzer Ausschnitt, damit der Treffer auch in langen Zeilen zu sehen ist. */
function Ausschnitt({ t }: { t: Treffer }) {
  const ab = Math.max(0, t.von - 24)
  return <span>{ab > 0 && '…'}{t.text.slice(ab, t.von).trimStart()}<mark>{t.text.slice(t.von, t.bis)}</mark>{t.text.slice(t.bis, t.bis + 120)}</span>
}

export function Suchtreffer() {
  const { wort, gross, regex } = useSuche()
  const [alle, setAlle] = useState<Projekttext[]>([])
  const [durch, setDurch] = useState<string | null>(null)
  const spaeter = useDeferredValue(wort)
  const baum = useProjekt((s) => s.baum)
  const gespeichert = useDokumente((s) => s.gespeichertUm)
  useEffect(() => {
    let weg = false
    texte().then((t) => !weg && setAlle(t)).catch(melden)
    return () => { weg = true }
  }, [spaeter, baum, gespeichert])

  let treffer: Treffer[] = [], falsch = ''
  try { treffer = suchen(alle, spaeter, { gross, regex }) } catch { falsch = 'Dieser Regex ist ungültig.' }
  const namen = regex ? [] : dateinamen(baum, spaeter.toLowerCase())
  const dateien = Map.groupBy(treffer, (t) => t.pfad)
  return (
    <section className="suche" aria-label="Suche im Projekt">
      <div className="wahl">
        <button className="knopf" aria-pressed={gross} title="Groß- und Kleinschreibung beachten" onClick={() => useSuche.setState({ gross: !gross })}>Aa</button>
        <button className="knopf" aria-pressed={regex} title="Regulärer Ausdruck" onClick={() => useSuche.setState({ regex: !regex })}>.*</button>
        <button className="knopf wort" aria-expanded={durch !== null} onClick={() => setDurch(durch === null ? '' : null)}>Ersetzen</button>
        <span role="status">{falsch || (treffer.length ? `${treffer.length >= HOECHSTENS ? 'über ' : ''}${treffer.length} Treffer` : 'Kein Treffer im Text')}</span>
      </div>
      {durch !== null && (
        <form className="ersetzen" onSubmit={(e) => { e.preventDefault(); void ersetzenFragen(wort, durch, { gross, regex }).catch(melden) }}>
          <input autoFocus aria-label="Im Projekt ersetzen durch" placeholder="Ersetzen durch" value={durch} spellCheck={false} onChange={(e) => setDurch(e.target.value)} />
          <button className="knopf zweit" disabled={!treffer.length}>Alle</button>
        </form>
      )}
      <div className="liste">
        {namen.length > 0 && <h3>Dateien</h3>}
        {namen.slice(0, 20).map((pfad) => <button key={pfad} className="zeile name" title={pfad} onClick={() => dateiOeffnen(pfad)}><Symbol name="datei" /><span>{pfad}</span></button>)}
        {[...dateien].map(([pfad, liste]) => (
          <div key={pfad}>
            <h3 title={pfad}>{pfad}</h3>
            {liste.map((t, i) => (
              <button key={i} className="zeile" title={t.text.trim()} onClick={() => void springen(t.pfad, t.zeile, t.von, t.bis).catch(melden)}>
                <small>{t.zeile}</small><Ausschnitt t={t} />
              </button>
            ))}
          </div>
        ))}
      </div>
    </section>
  )
}
