// Dünne Leiste am unteren Rand: links das Kompilieren, rechts die offene Datei.
import { useEffect, useState } from 'react'
import { Symbol } from '../gemeinsam/Symbol'
import { dokument, useCursor, useDokumente } from '../module/editor/dokumente'
import { kompilieren, useKompilieren } from '../module/kompilieren/kompilieren'
import { zusammenfassung } from '../module/kompilieren/Probleme'
import { texte } from '../module/projekt/texte'
import { useProjekt } from '../module/projekt/projekt'
import { woerter } from '../module/projekt/index'
import { gliederung, type Punkt } from '../module/editor/gliederung'
import { Formatierstand } from '../module/formatieren/Formatierstand'
import { Sprachstand, Sprachwahl } from '../module/sprache/Funde'
import { useSprache } from '../module/sprache/sprache'
import { zoomen } from './zoom'
import { bereichZeigen, werkzeugOeffnen } from './anordnung'

const ENGINES = { pdflatex: 'pdfLaTeX', xelatex: 'XeLaTeX', lualatex: 'LuaLaTeX' }

function Balken({ anteil }: { anteil: number | null }) {
  const prozent = anteil === null ? undefined : Math.round(anteil * 100)
  return <span className={`balken ${anteil === null ? 'unbekannt' : ''}`} role="progressbar" aria-label="Kompilieren" aria-valuemin={0} aria-valuemax={100} aria-valuenow={prozent}><i style={{ width: prozent === undefined ? undefined : `${prozent}%` }} /></span>
}

function Kompilierstand() {
  const { tex, laeuft, einrichten, schritt, anteil, resultat, probleme, fehler, problemeOffen, haupt, wartet, veraltet } = useKompilieren()
  if (tex === undefined) return null
  const umschalten = () => {
    useSprache.setState({ listeOffen: false })
    useKompilieren.setState({ problemeOffen: !problemeOffen })
  }
  if (einrichten || laeuft) return (
    <span className="teil" title={schritt}>
      <i className="kreis" /><Balken anteil={anteil} />{laeuft && anteil !== null && <b>{Math.round(anteil * 100)} %</b>}<span role="status">{schritt}</span>
    </span>
  )
  if (tex === null) return <button className="teil" onClick={() => bereichZeigen('pdf')}>LaTeX fehlt noch</button>
  if (!resultat && !fehler) return <button className="teil" title="Kompilieren (Strg+Eingabe)" disabled={!haupt} onClick={() => void kompilieren()}><i className="ampel aus" />{haupt ? 'Noch nicht kompiliert' : 'Keine Hauptdatei gefunden'}</button>
  const schlecht = !veraltet && (!!fehler || resultat?.art === 'fehler')
  // Ohne Meldungen gibt es nichts aufzuklappen, dann hilft der Klick beim Kompilieren.
  const los = veraltet && !probleme.length && !problemeOffen
  return (
    <button className={`teil ${schlecht ? 'schlecht' : ''}`} aria-expanded={los ? undefined : problemeOffen} title={wartet || (veraltet ? 'Das PDF zeigt noch den vorigen Stand. Strg+S speichert und kompiliert.' : 'Fehler und Warnungen ein- oder ausblenden')} onClick={los ? () => void kompilieren() : umschalten}>
      {veraltet ? <i className="ampel aus" /> : schlecht ? <i className="ampel rot" /> : <Symbol name="haken" groesse={13} className="gut" />}
      <span>{veraltet ? 'Noch nicht kompiliert' : fehler ? 'Nicht kompiliert' : schlecht ? 'Kompilieren fehlgeschlagen' : `Fertig in ${(resultat!.dauerMs / 1000).toFixed(1).replace('.', ',')} s`}</span>
      {probleme.length > 0 && <span>{zusammenfassung(probleme)}</span>}
      {!los && <Symbol name="klappe" groesse={11} className={problemeOffen ? '' : 'auf-klappe'} />}
    </button>
  )
}

const NICHTS = { woerter: 0, punkte: [] as Punkt[] }
/** Umfang und Überschriften des ganzen Dokuments. */
function useDokument() {
  const [stand, setStand] = useState(NICHTS)
  const { haupt } = useKompilieren()
  const baum = useProjekt((s) => s.baum)
  const gespeichert = useDokumente((s) => s.gespeichertUm)
  useEffect(() => {
    let weg = false
    if (!haupt) setStand(NICHTS)
    else void texte().then((t) => {
      if (weg) return
      const { dateien, punkte } = gliederung(haupt, t)
      setStand({ punkte, woerter: t.reduce((n, d) => (dateien.has(d.pfad) ? n + woerter(d.text) : n), 0) })
    }).catch(() => {})
    return () => { weg = true }
  }, [haupt, baum, gespeichert])
  return stand
}

/** Wo der Nutzer gerade ist: Datei und Überschriften darüber. */
function Standort({ punkte }: { punkte: Punkt[] }) {
  const aktiv = useDokumente((s) => s.aktiv)
  const cursor = useCursor()
  if (!aktiv) return null
  const weg: Punkt[] = []
  if (cursor.pfad === aktiv) for (const p of punkte) {
    if (p.pfad !== aktiv || p.zeile > cursor.zeile) continue
    while (weg.length && weg[weg.length - 1].tiefe >= p.tiefe) weg.pop()
    weg.push(p)
  }
  const text = [aktiv, ...weg.map((p) => `${p.nummer} ${p.titel}`.trim())].join(' › ')
  return <span className="teil ort" title={text}><span>{text}</span></span>
}

export function Statusleiste() {
  const { haupt, engine } = useKompilieren()
  const aktiv = useDokumente((s) => s.aktiv)
  const cursor = useCursor()
  const zoom = useProjekt((s) => s.einstellungen.zoom) ?? 100
  const { woerter: zahl, punkte } = useDokument()
  return (
    <footer className="status" aria-label="Status">
      <span className="abschnitt"><Kompilierstand /></span>
      <span className="abschnitt"><Sprachstand /><Sprachwahl /></span>
      <span className="abschnitt"><Formatierstand /></span>
      <span className="abschnitt dehnbar">
        <Standort punkte={punkte} />
        {cursor.pfad === aktiv && dokument(aktiv) && <span className="teil">{cursor.markiert ? `${cursor.markiert} Zeichen markiert` : `Zeile ${cursor.zeile}, Spalte ${cursor.spalte}`}</span>}
      </span>
      <span className="fuellung" />
      {zoom !== 100 && <span className="abschnitt"><button className="teil" title="Größe der Oberfläche (Strg und Plus oder Minus). Klick stellt 100 % ein." onClick={() => zoomen(0)}>Größe {zoom} %</button></span>}
      {haupt && zahl > 0 && <span className="abschnitt"><span className="teil" title="Wörter im ganzen Dokument, ungefähr: ohne Befehle, Formeln, Kommentare und Literatur">≈ {zahl.toLocaleString('de-DE')} Wörter</span></span>}
      {haupt && <span className="abschnitt"><button className="teil" title="Hauptdatei und Engine, ändern in den Einstellungen" onClick={() => werkzeugOeffnen('einstellungen')}>{haupt.split('/').pop()} · {ENGINES[engine]}</button></span>}
    </footer>
  )
}
