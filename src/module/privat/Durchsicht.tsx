// Was Claude nicht zu sehen bekommt: vor dem ersten Start und jederzeit danach.
import { useEffect, useRef, useState } from 'react'
import { rust } from '../../gemeinsam/rust'
import { enthaelt } from './finden'
import { usePrivat } from './privat'

export function Durchsicht() {
  const d = usePrivat((s) => s.durchsicht)
  return d && <Dialog key={`${d.projekt} ${d.anlass}`} d={d} />
}

const TITEL = { zugriff: 'Claude Zugriff auf dieses Projekt geben?', neu: 'Ist das auch privat?', ansehen: 'Was Claude nicht sieht' }
const JA = { zugriff: 'Zugriff erlauben', neu: 'Weiter', ansehen: 'Speichern' }
const groesse = (b: number) => (b > 1e6 ? `${(b / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

function Dialog({ d }: { d: NonNullable<ReturnType<typeof usePrivat.getState>['durchsicht']> }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { begriffe, abgelehnt, frei, dateien } = d.privat
  const gefunden = d.funde.map((f) => f.wert)
  // Selbst Eingetragenes und Vorschläge, das Neue zuerst.
  const [liste, setListe] = useState(() => [...d.neue, ...new Set([...begriffe, ...gefunden.filter((w) => !d.neue.includes(w) && !begriffe.some((b) => enthaelt(b, w)))])])
  const [an, setAn] = useState(() => new Set([...begriffe, ...d.neue]))
  const [sichtbar, setSichtbar] = useState(() => new Set(frei))
  const [neu, setNeu] = useState('')
  const [fehler, setFehler] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  useEffect(() => { dialog.current!.showModal() }, [])
  const weg = () => usePrivat.setState({ durchsicht: null })
  const umschalten = (menge: Set<string>, setzen: (m: Set<string>) => void, wert: string) => { const m = new Set(menge); if (!m.delete(wert)) m.add(wert); setzen(m) }
  const dazu = () => {
    const wert = neu.trim()
    if (!wert) return
    if (!liste.includes(wert)) setListe([wert, ...liste])
    setAn(new Set([...an, wert]))
    setNeu('')
  }
  const los = async () => {
    setLaeuft(true)
    setFehler('')
    try {
      const letzter = neu.trim(), alle = letzter ? [...new Set([letzter, ...liste])] : liste
      const ja = alle.filter((w) => an.has(w) || w === letzter)
      await rust.privatMerken(d.projekt, ja, [...new Set([...abgelehnt, ...alle])].filter((w) => !ja.includes(w)), dateien.map((x) => x.pfad).filter((p) => sichtbar.has(p)))
      await d.dann()
      weg()
    } catch (e) {
      setFehler(String(e))
      setLaeuft(false)
    }
  }
  return (
    <dialog ref={dialog} className="durchsicht" onClose={weg} aria-labelledby="durchsicht-titel">
      <form onSubmit={(e) => { e.preventDefault(); if (neu.trim() && document.activeElement?.id === 'privat-neu') dazu(); else void los() }}>
        <h2 id="durchsicht-titel">{TITEL[d.anlass]}</h2>
        {d.anlass === 'zugriff' && <p>{`Claude bekommt eine Kopie von „${d.name}“ und kann nichts außerhalb davon lesen. Was es liest, geht an Anthropic.

In der Kopie und ihrem PDF stehen statt der Angaben hier nur Platzhalter. Du siehst überall weiter die echten.`}</p>}
        {d.anlass === 'neu' && <p>Das ist seit der letzten Durchsicht dazugekommen. Angehaktes bekommt Claude nicht zu sehen.</p>}
        {d.anlass === 'ansehen' && <p>Gilt ab der nächsten Nachricht. Was Claude in dieser Unterhaltung schon gelesen hat, kennt es noch. Beginne dann eine neue.</p>}
        <section>
          <h3>Wird ersetzt</h3>
          <div className="kaestchen">
            {d.markiert.map((w) => <label key={`m ${w}`}><input type="checkbox" checked disabled /><span>{w}</span><small>mit \private markiert</small></label>)}
            {liste.map((w) => (
              <label key={w}>
                <input type="checkbox" checked={an.has(w)} onChange={() => umschalten(an, setAn, w)} /><span>{w}</span>
                <small>{d.neue.includes(w) ? 'gefunden' : ''}</small>
              </label>
            ))}
            {!d.markiert.length && !liste.length && <p>Texwell hat keine Namen oder Nummern gefunden.</p>}
          </div>
          <div className="dazu">
            <input id="privat-neu" placeholder="Noch ein Name, eine Nummer oder ein Wort" aria-label="Weitere private Angabe" value={neu} spellCheck={false} onChange={(e) => setNeu(e.target.value)} />
            <button type="button" className="knopf zweit" disabled={!neu.trim()} onClick={dazu}>Hinzufügen</button>
          </div>
          <p className="klein">Texwell findet nicht alles. Sicher ist, was du hier einträgst oder im Text markierst: Rechtsklick, „Vor Claude verbergen“.</p>
        </section>
        {d.anlass !== 'neu' && dateien.length > 0 && (
          <section>
            <h3>Diese Dateien darf Claude sehen</h3>
            <p className="klein">In Bilder und PDFs kann Texwell nicht hineinsehen. Ohne Haken bekommt Claude nur eine leere Fläche.</p>
            <div className="kaestchen">
              {dateien.map((x) => <label key={x.pfad}><input type="checkbox" checked={sichtbar.has(x.pfad)} onChange={() => umschalten(sichtbar, setSichtbar, x.pfad)} /><span>{x.pfad}</span><small>{groesse(x.groesse)}</small></label>)}
            </div>
          </section>
        )}
        <div className="falsch" role="alert">{fehler}</div>
        <div className="knoepfe">
          <button type="button" className="knopf" onClick={weg}>Abbrechen</button>
          <button className="knopf haupt" disabled={laeuft}>{JA[d.anlass]}</button>
        </div>
      </form>
    </dialog>
  )
}
