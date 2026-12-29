// Dünne Leiste am unteren Rand: links das Kompilieren, rechts die offene Datei.
import { useEffect, useState } from 'react'
import { Symbol } from '../gemeinsam/Symbol'
import { dokument, useCursor, useDokumente } from '../module/editor/dokumente'
import { useKompilieren } from '../module/kompilieren/kompilieren'
import { zusammenfassung } from '../module/kompilieren/Probleme'
import { texte } from '../module/projekt/texte'
import { useProjekt } from '../module/projekt/projekt'
import { woerter } from '../module/projekt/index'
import { gliederung } from '../module/editor/gliederung'
import { bereichZeigen, werkzeugOeffnen } from './anordnung'

const ENGINES = { pdflatex: 'pdfLaTeX', xelatex: 'XeLaTeX', lualatex: 'LuaLaTeX' }

function Balken({ anteil }: { anteil: number | null }) {
  const prozent = anteil === null ? undefined : Math.round(anteil * 100)
  return <span className={`balken ${anteil === null ? 'unbekannt' : ''}`} role="progressbar" aria-label="Kompilieren" aria-valuemin={0} aria-valuemax={100} aria-valuenow={prozent}><i style={{ width: prozent === undefined ? undefined : `${prozent}%` }} /></span>
}

function Kompilierstand() {
  const { tex, laeuft, einrichten, schritt, anteil, resultat, probleme, fehler, problemeOffen } = useKompilieren()
  if (tex === undefined) return null
  const umschalten = () => useKompilieren.setState({ problemeOffen: !problemeOffen })
  if (einrichten || laeuft) return (
    <span className="teil" title={schritt}>
      <Balken anteil={anteil} />{laeuft && anteil !== null && <b>{Math.round(anteil * 100)} %</b>}<span role="status">{schritt} …</span>
    </span>
  )
  if (tex === null) return <button className="teil" onClick={() => bereichZeigen('pdf')}>LaTeX fehlt noch</button>
  if (!resultat && !fehler) return null
  const schlecht = !!fehler || resultat?.art === 'fehler'
  return (
    <button className={`teil ${schlecht ? 'schlecht' : ''}`} aria-expanded={problemeOffen} title="Fehler und Warnungen ein- oder ausblenden" onClick={umschalten}>
      <i className={`ampel ${schlecht ? 'rot' : probleme.some((p) => p.art === 'warnung') ? 'gelb' : 'gruen'}`} />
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
  if (zustaende.includes('offen')) return <span className="teil">Speichert …</span>
  return um && <span className="teil">Gespeichert {um.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</span>
}

function Woerter() {
  const [zahl, setZahl] = useState(0)
  const { haupt } = useKompilieren()
  const baum = useProjekt((s) => s.baum)
  const gespeichert = useDokumente((s) => s.gespeichertUm)
  useEffect(() => {
    let weg = false
    if (haupt) void texte().then((t) => {
      if (weg) return
      const { dateien } = gliederung(haupt, t)
      setZahl(t.reduce((n, d) => (dateien.has(d.pfad) ? n + woerter(d.text) : n), 0))
    }).catch(() => {})
    return () => { weg = true }
  }, [haupt, baum, gespeichert])
  return haupt && zahl > 0 && <span className="teil" title="Wörter im ganzen Dokument, ungefähr: ohne Befehle, Formeln, Kommentare und Literatur">≈ {zahl.toLocaleString('de-DE')} Wörter</span>
}

export function Statusleiste() {
  const { haupt, engine } = useKompilieren()
  const aktiv = useDokumente((s) => s.aktiv)
  const cursor = useCursor()
  return (
    <footer className="status" aria-label="Status">
      <Kompilierstand />
      <span className="fuellung" />
      {cursor.pfad === aktiv && dokument(aktiv) && <span className="teil">{cursor.markiert ? `${cursor.markiert} Zeichen markiert` : `Zeile ${cursor.zeile}, Spalte ${cursor.spalte}`}</span>}
      <Woerter />
      {haupt && <button className="teil" title="Hauptdatei und Engine, ändern in den Einstellungen" onClick={() => werkzeugOeffnen('einstellungen')}>{haupt.split('/').pop()} · {ENGINES[engine]}</button>}
      <Speicherstand />
    </footer>
  )
}
