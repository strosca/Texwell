// Linke Hälfte der Maske, wenn die Vorlage ein Gerüst ist: Gespräch mit Claude, Durchsicht, Dateien.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ClaudeZeichen, Symbol } from '../../gemeinsam/Symbol'
import { darueber, darunter } from './ableiten'
import type { Geruest, Zug } from './geruest'
import { stellen, type Stelle } from './persoenlich'

export function Wunschfeld({ titel, beispiel, wunsch, setWunsch, denkt, senden, abbrechen, children }: { titel: string; beispiel: string; wunsch: string; setWunsch: (w: string) => void; denkt: boolean; senden: () => void; abbrechen: () => void; children?: React.ReactNode }) {
  return (
    <div className="layoutwunsch">
      <label htmlFor="layoutwunsch"><ClaudeZeichen />{titel}</label>
      <div className="wunschzeile">
        <textarea id="layoutwunsch" rows={2} disabled={denkt} value={wunsch} placeholder={beispiel}
          onChange={(e) => setWunsch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); senden() } }} />
        <button type="button" className="knopf senden" title={denkt ? 'Abbrechen' : 'An Claude senden'} aria-label={denkt ? 'Abbrechen' : 'An Claude senden'} disabled={!denkt && !wunsch.trim()} onClick={denkt ? abbrechen : senden}><Symbol name={denkt ? 'stopp' : 'senden'} /></button>
      </div>
      {children}
    </div>
  )
}

/** Ein Text aus dem Gerüst. Übernommen wird erst beim Verlassen des Feldes, sonst verschiebt sich beim Tippen alles. */
function Zeile({ s, setzen, aus, zeigen }: { s: Stelle; setzen: (text: string) => void; aus: boolean; zeigen: () => void }) {
  const [wert, setWert] = useState(s.text)
  const fertig = () => { if (wert !== s.text) setzen(wert) }
  return (
    <div className="stelle">
      <textarea rows={1} aria-label={`Text in ${s.pfad}`} title={s.pfad} spellCheck={false} disabled={aus} value={wert} onFocus={zeigen} onChange={(e) => setWert(e.target.value)} onBlur={fertig}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur() } }} />
      <button type="button" className="knopf" title="Entfernen" aria-label={`„${s.text.trim().slice(0, 40)}“ entfernen`} disabled={aus} onClick={() => setzen('')}><Symbol name="zu" groesse={12} /></button>
    </div>
  )
}

function Datei({ pfad, text, setzen, aus }: { pfad: string; text: string; setzen: (t: string) => void; aus: boolean }) {
  const [offen, setOffen] = useState(false)
  return (
    <details onToggle={(e) => setOffen(e.currentTarget.open)}>
      <summary><Symbol name="klappe" />{pfad}</summary>
      {offen && <textarea className="quelltext" aria-label={pfad} rows={Math.min(24, text.split('\n').length + 1)} spellCheck={false} disabled={aus} value={text} onChange={(e) => setzen(e.target.value)} />}
    </details>
  )
}

/** Was in der Vorschau eingerahmt ist. `nr` zählt gleiche Texte. */
export type Markierung = { text: string; nr: number; gesamt: number }

/** Welche Überschriften des Projekts die Vorlage haben soll. Unter einem abgewählten Kapitel bleibt die Liste zu. */
function Kapitelwahl({ geruest: { kapitel = [], auswahl = [] }, waehlen, aus, zeigen }: { geruest: Geruest; waehlen: (auswahl: number[]) => void; aus: boolean; zeigen: (m: Markierung | null) => void }) {
  const da = new Set(auswahl), oben = Math.min(...kapitel.map((k) => k.rang))
  const umschalten = (i: number) => {
    const neu = new Set(da)
    if (da.has(i)) for (const n of [i, ...darunter(kapitel, i)]) neu.delete(n)
    else for (const n of [i, ...darueber(kapitel, i)]) neu.add(n)
    zeigen(da.has(i) ? null : { text: kapitel[i].titel, nr: 0, gesamt: 0 })
    waehlen([...neu].sort((a, b) => a - b))
  }
  return (
    <details open className="kapitelwahl">
      <summary><Symbol name="klappe" />Kapitel<small className="leise">{auswahl.length} von {kapitel.length}</small></summary>
      <p className="leise">Gewählte Überschriften kommen mit ihrem Titel in die Vorlage, ohne den Text darunter. Ohne Auswahl stehen dort nur „Kapitel“ und „Abschnitt“.</p>
      <div className="liste">
        {kapitel.map((k, i) => darueber(kapitel, i).every((n) => da.has(n)) && (
          <label key={i} style={{ paddingLeft: (k.rang - oben) * 22 }}><input type="checkbox" checked={da.has(i)} disabled={aus} onChange={() => umschalten(i)} /><span>{k.titel || 'Ohne Titel'}</span></label>
        ))}
      </div>
    </details>
  )
}

const GRUPPEN = [['text', 'Das steht noch darin'], ['platzhalter', 'Platzhalter'], ['kommentar', 'Kommentare im Quelltext']] as const

export function GeruestTeil({ zeigen, zurueck, geruest, setGeruest, verlauf, zurueckZu, denkt, kapitelWaehlen, children }: { zeigen: (m: Markierung | null) => void; /** Fehlt, wenn es nichts zurückzunehmen gibt. */ zurueck?: () => void; kapitelWaehlen: (auswahl: number[]) => void; geruest: Geruest; /** Änderungen mit derselben `folge` direkt nacheinander zählen als ein Schritt. */ setGeruest: (g: Geruest, folge?: string) => void; verlauf: Zug[]; zurueckZu: (nr: number) => void; denkt: boolean; children: React.ReactNode }) {
  const alle = useMemo(() => stellen(geruest.dateien), [geruest.dateien])
  const setDateien = (dateien: Record<string, string>, folge?: string) => setGeruest({ ...geruest, dateien }, folge)
  const ende = useRef<HTMLDivElement>(null)
  useEffect(() => { if (verlauf.length) ende.current?.scrollIntoView({ block: 'nearest' }) }, [verlauf.length])
  const setzen = (s: Stelle, neu: string) => {
    const t = geruest.dateien[s.pfad]
    // Von einem Kommentar geht das Prozentzeichen mit.
    setDateien({ ...geruest.dateien, [s.pfad]: t.slice(0, s.von - (s.art === 'kommentar' && !neu ? 1 : 0)) + neu + t.slice(s.bis) })
  }
  const letzter = verlauf.findLastIndex((z) => z.vorher)
  return (
    <>
      {verlauf.length > 0 && (
        <div className="geruestchat" role="log" aria-label="Gespräch mit Claude">
          {verlauf.map((z, i) => (
            <div key={i}>
              <p className="von-mir">{z.wunsch}</p>
              <p className={z.fehler ? 'falsch' : ''}>{z.antwort}{i === letzter && !denkt && <button type="button" className="knopf" onClick={() => zurueckZu(i)}>Rückgängig</button>}</p>
            </div>
          ))}
          <div ref={ende} />
        </div>
      )}
      {children}
      {geruest.hinweise.length > 0 && <ul className="geruesthinweise">{geruest.hinweise.map((h) => <li key={h}>{h}</li>)}</ul>}
      <div className="formular durchsicht">
        <div className="zurueckzeile"><button type="button" className="knopf zweit" title="Nimmt deine letzte Änderung an der Vorlage zurück (Strg+Z)" disabled={!zurueck || denkt} onClick={zurueck}><Symbol name="rueck" />Rückgängig</button></div>
        {!!geruest.kapitel?.length && <Kapitelwahl geruest={geruest} waehlen={kapitelWaehlen} aus={denkt} zeigen={zeigen} />}
        {GRUPPEN.map(([art, titel]) => {
          const teil = alle.filter((s) => s.art === art)
          return teil.length > 0 && (
            <details key={art} open={art === 'text'} className={art}>
              <summary><Symbol name="klappe" />{titel}<small className="leise">{teil.length}</small></summary>
              {art === 'text' && <p className="leise">Uni und Betreuende bleiben. Sieh nach, ob noch etwas Persönliches dabei ist. Du kannst alles ändern oder entfernen. Was du anklickst, ist rechts eingerahmt.</p>}
              {teil.map((s, i) => <Zeile key={`${s.pfad} ${s.text} ${i}`} s={s} aus={denkt} setzen={(t) => setzen(s, t)}
                zeigen={() => { const gleiche = alle.filter((x) => x.art !== 'kommentar' && x.text === s.text); zeigen(s.art === 'kommentar' ? null : { text: s.text, nr: gleiche.indexOf(s), gesamt: gleiche.length }) }} />)}
            </details>
          )
        })}
        <details>
          <summary><Symbol name="klappe" />Dateien<small className="leise">{Object.keys(geruest.dateien).length + Object.keys(geruest.beilagen.dateien).length}</small></summary>
          <div className="geruestdateien">
            {Object.keys(geruest.dateien).sort().map((p) => <Datei key={p} pfad={p} text={geruest.dateien[p]} aus={denkt} setzen={(t) => setDateien({ ...geruest.dateien, [p]: t }, p)} />)}
            {Object.keys(geruest.beilagen.dateien).sort().map((p) => (
              <p key={p} className="beilage"><span>{p}</span><button type="button" className="knopf" title="Nicht übernehmen" aria-label={`${p} nicht übernehmen`} disabled={denkt} onClick={() => setGeruest({ ...geruest, beilagen: { ...geruest.beilagen, dateien: Object.fromEntries(Object.entries(geruest.beilagen.dateien).filter(([x]) => x !== p)) } })}><Symbol name="zu" groesse={12} /></button></p>
            ))}
          </div>
        </details>
      </div>
    </>
  )
}
