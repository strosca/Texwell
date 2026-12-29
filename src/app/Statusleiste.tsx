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
  const { tex, laeuft, einrichten, schritt, anteil, resultat, probleme, fehler, problemeOffen, haupt } = useKompilieren()
  if (tex === undefined) return null
  const umschalten = () => {
    useSprache.setState({ listeOffen: false })
    useKompilieren.setState({ problemeOffen: !problemeOffen })
  }
  if (einrichten || laeuft) return (
    <span className="teil" title={schritt}>
      <i className="kreis" /><Balken anteil={anteil} />{laeuft && anteil !== null && <b>{Math.round(anteil * 100)} %</b>}<span role="status">{schritt} …</span>
    </span>
  )
  if (tex === null) return <button className="teil" onClick={() => bereichZeigen('pdf')}>LaTeX fehlt noch</button>
  if (!resultat && !fehler) return <button className="teil" title="Kompilieren (Strg+Eingabe)" disabled={!haupt} onClick={() => void kompilieren()}><i className="ampel aus" />{haupt ? 'Noch nicht kompiliert' : 'Keine Hauptdatei gefunden'}</button>
  const schlecht = !!fehler || resultat?.art === 'fehler'
  return (
    <button className={`teil ${schlecht ? 'schlecht' : ''}`} aria-expanded={problemeOffen} title="Fehler und Warnungen ein- oder ausblenden" onClick={umschalten}>
      {schlecht ? <i className="ampel rot" /> : <Symbol name="haken" groesse={13} className="gut" />}
      <span>{fehler ? 'Nicht kompiliert' : schlecht ? 'Kompilieren fehlgeschlagen' : `Fertig in ${(resultat!.dauerMs / 1000).toFixed(1).replace('.', ',')} s`}</span>
      {probleme.length > 0 && <span>{zusammenfassung(probleme)}</span>}
      <Symbol name="klappe" groesse={11} className={problemeOffen ? '' : 'auf-klappe'} />
    </button>
  )
}

function Speicherstand() {
  const offen = useDokumente((s) => s.offen)
  const um = useDokumente((s) => s.gespeichertUm)
  const zustaende = Object.values(offen).map((o) => o.zustand)
  if (zustaende.some((z) => z !== 'sauber' && z !== 'offen')) return <span className="teil schlecht">Nicht alles gespeichert</span>
  if (Object.values(offen).some((o) => o.manuell && o.zustand === 'offen')) return <span className="teil" title="Beim Zeichnen und Zuschneiden speicherst du selbst, mit Strg+S oder „Speichern“">Änderungen nicht gespeichert</span>
  if (zustaende.includes('offen')) return <span className="teil">Speichert …</span>
  return um && <span className="teil">Gespeichert {um.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</span>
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
  return <span className="teil ort" title={[aktiv, ...weg.map((p) => p.titel)].join(' › ')}><span>{[aktiv, ...weg.map((p) => p.titel)].join(' › ')}</span></span>
}

export function Statusleiste() {
  const { haupt, engine } = useKompilieren()
  const aktiv = useDokumente((s) => s.aktiv)
  const cursor = useCursor()
  const zoom = useProjekt((s) => s.einstellungen.zoom) ?? 100
  const { woerter: zahl, punkte } = useDokument()
  return (
    <footer className="status" aria-label="Status">
      <Kompilierstand />
      <Sprachstand />
      <Sprachwahl />
      <Standort punkte={punkte} />
      <span className="fuellung" />
      {zoom !== 100 && <button className="teil" title="Größe der Oberfläche (Strg und Plus oder Minus). Klick stellt 100 % ein." onClick={() => zoomen(0)}>Größe {zoom} %</button>}
      {cursor.pfad === aktiv && dokument(aktiv) && <span className="teil">{cursor.markiert ? `${cursor.markiert} Zeichen markiert` : `Zeile ${cursor.zeile}, Spalte ${cursor.spalte}`}</span>}
      {haupt && zahl > 0 && <span className="teil" title="Wörter im ganzen Dokument, ungefähr: ohne Befehle, Formeln, Kommentare und Literatur">≈ {zahl.toLocaleString('de-DE')} Wörter</span>}
      {haupt && <button className="teil" title="Hauptdatei und Engine, ändern in den Einstellungen" onClick={() => werkzeugOeffnen('einstellungen')}>{haupt.split('/').pop()} · {ENGINES[engine]}</button>}
      <Speicherstand />
    </footer>
  )
}
