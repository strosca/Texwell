import { useEffect, useState } from 'react'
import { Logo, Symbol, type SymbolName } from '../gemeinsam/Symbol'
import { ordnername } from '../gemeinsam/ordnername'
import { ClaudeKnopf } from '../module/claude/ClaudeEbene'
import { alsVorlageSpeichern } from '../module/vorlagen/vorlagen'
import { useDokumente } from '../module/editor/dokumente'
import { abbrechen, kompilieren, projektEinstellen, useKompilieren } from '../module/kompilieren/kompilieren'
import { zusammenfassung } from '../module/kompilieren/Probleme'
import { projekteinstellungen, projektOeffnen, projektSchliessen, projektWaehlen, useProjekt } from '../module/projekt/projekt'
import { melden } from '../gemeinsam/meldung'
import { BEREICHE, anordnungZuruecksetzen, bereichUmschalten, bereichZeigen, useSichtbar, werkzeugOeffnen, type Bereich } from './anordnung'

const SYMBOLE: Record<Bereich, SymbolName> = { dateien: 'ordner', gliederung: 'gliederung', pdf: 'datei' }

function Speicherstand() {
  const offen = useDokumente((s) => s.offen)
  const um = useDokumente((s) => s.gespeichertUm)
  const zustaende = Object.values(offen).map((o) => o.zustand)
  if (zustaende.some((z) => z !== 'sauber' && z !== 'offen')) return <span className="stand schlecht">nicht alles gespeichert</span>
  if (zustaende.includes('offen')) return <span className="stand">speichert …</span>
  return um && <span className="stand">gespeichert {um.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</span>
}

function Kompilierstand() {
  const { tex, laeuft, einrichten, schritt, resultat, probleme, fehler } = useKompilieren()
  if (tex === undefined) return null
  const zeigen = () => {
    bereichZeigen('pdf')
    useKompilieren.setState({ problemeOffen: true })
  }
  if (einrichten || laeuft) return <span className="stand schritt" role="status" title={schritt}>{schritt} …</span>
  if (tex === null) return <button className="knopf stand" onClick={() => bereichZeigen('pdf')}>LaTeX fehlt noch</button>
  if (fehler) return <button className="knopf stand schlecht" onClick={zeigen}>Nicht kompiliert</button>
  if (!resultat) return null
  const text = resultat.art === 'fehler' ? zusammenfassung(probleme.filter((p) => p.art === 'fehler')) || 'Fehlgeschlagen' : `fertig in ${(resultat.dauerMs / 1000).toFixed(1).replace('.', ',')} s`
  return <button className={`knopf stand ${resultat.art === 'fehler' ? 'schlecht' : ''}`} title="Fehler und Warnungen zeigen" onClick={zeigen}>{text}</button>
}

function Kompilieren() {
  const { tex, laeuft, einrichten } = useKompilieren()
  useProjekt((s) => s.einstellungen.projekte)
  const { auto } = projekteinstellungen()
  return (
    <>
      {laeuft
        ? <button className="knopf haupt" onClick={abbrechen}><Symbol name="stopp" />Abbrechen</button>
        : <button className="knopf haupt" disabled={!tex || einrichten} title="Kompilieren (Strg+Eingabe)" onClick={() => void kompilieren()}><Symbol name="start" />Kompilieren</button>}
      <button className="knopf" aria-pressed={auto} title="Nach jedem Speichern automatisch kompilieren" onClick={() => void projektEinstellen({ auto: !auto }).catch(melden)}>Auto</button>
      <Kompilierstand />
    </>
  )
}

export function Kopfleiste() {
  const projekt = useProjekt((s) => s.projekt)!
  const zuletzt = useProjekt((s) => s.einstellungen.zuletzt)
  const sichtbar = useSichtbar()
  const [menue, setMenue] = useState(false)
  useEffect(() => {
    if (!menue) return
    const weg = () => setMenue(false)
    const taste = (e: KeyboardEvent) => e.key === 'Escape' && weg()
    // Der Klick, der das Menü öffnet, kommt hier auch noch an und würde es gleich wieder schließen.
    const klick = (e: MouseEvent) => !(e.target as Element).closest('.projekt') && weg()
    addEventListener('click', klick)
    addEventListener('keydown', taste)
    return () => {
      removeEventListener('click', klick)
      removeEventListener('keydown', taste)
    }
  }, [menue])
  return (
    <header className="kopf">
      <button className="knopf startknopf" title="Zur Startseite" aria-label="Zur Startseite" onClick={() => void projektSchliessen().catch(melden)}><Logo /></button>
      <button className="knopf projekt" title={projekt.pfad} aria-haspopup="menu" aria-expanded={menue} onClick={() => setMenue(!menue)}>
        <h1>{projekt.name}</h1>
        <Symbol name="klappe" groesse={13} />
      </button>
      {menue && (
        <div className="menue" role="menu" style={{ left: 56, top: 46, maxWidth: 420 }}>
          {zuletzt.filter((p) => p !== projekt.pfad).slice(0, 6).map((p) => (
            <button key={p} role="menuitem" title={p} onClick={() => void projektOeffnen(p).catch(melden)}>{ordnername(p)} <small>{p}</small></button>
          ))}
          <button role="menuitem" onClick={() => void projektWaehlen()}>Anderen Ordner öffnen …</button>
          <button role="menuitem" onClick={alsVorlageSpeichern}>Als Vorlage speichern …</button>
          <button role="menuitem" onClick={() => void projektSchliessen().catch(melden)}>Zur Startseite</button>
        </div>
      )}
      <Speicherstand />
      <span className="fuellung" />
      <Kompilieren />
      <span className="fuellung" />
      <button className="knopf" title="Im Projekt suchen (Strg+Umschalt+F)" aria-label="Im Projekt suchen" onClick={() => werkzeugOeffnen('suche')}><Symbol name="lupe" /></button>
      {(Object.keys(BEREICHE) as Bereich[]).map((id) => (
        <button key={id} className="knopf" aria-pressed={sichtbar[id]} title={`${BEREICHE[id]} ein- oder ausklappen`} onClick={() => bereichUmschalten(id)}>
          <Symbol name={SYMBOLE[id]} /><span className="wort">{BEREICHE[id]}</span>
        </button>
      ))}
      <button className="knopf" title="Anordnung zurücksetzen" aria-label="Anordnung zurücksetzen" onClick={anordnungZuruecksetzen}><Symbol name="slots" /></button>
      <button className="knopf" title="Einstellungen" aria-label="Einstellungen" onClick={() => werkzeugOeffnen('einstellungen')}><Symbol name="regler" /></button>
      <ClaudeKnopf />
    </header>
  )
}
