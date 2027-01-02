import { useEffect, useState } from 'react'
import { Logo, Symbol } from '../gemeinsam/Symbol'
import { ordnername } from '../gemeinsam/ordnername'
import { ClaudeKnopf } from '../module/claude/ClaudeEbene'
import { formatieren } from '../module/formatieren/formatieren'
import { anzahl, useGit } from '../module/git/git'
import { rust } from '../gemeinsam/rust'
import { alsVorlageSpeichern, alsZipExportieren } from '../module/vorlagen/vorlagen'
import { abbrechen, kompilieren, projektEinstellen, useKompilieren } from '../module/kompilieren/kompilieren'
import { andocken } from '../module/pdf/fenster'
import { projekteinstellungen, projektOeffnen, projektSchliessen, projektWaehlen, useProjekt } from '../module/projekt/projekt'
import { melden } from '../gemeinsam/meldung'
import { Fensterknoepfe, ziehbar } from './Fensterleiste'
import { useSpeicherstand } from './speicherstand'
import { anordnungZuruecksetzen, werkzeugOeffnen } from './anordnung'

function Kompilieren() {
  const { tex, laeuft, einrichten } = useKompilieren()
  useProjekt((s) => s.einstellungen.projekte)
  const { auto } = projekteinstellungen()
  return (
    <>
      {laeuft
        ? <button className="knopf haupt" onClick={abbrechen}><Symbol name="stopp" />Abbrechen</button>
        : <button className="knopf haupt" disabled={!tex || einrichten} title="Kompilieren (Strg+Eingabe)" onClick={() => void kompilieren()}><Symbol name="start" />Kompilieren</button>}
      <button className="knopf auto" role="switch" aria-checked={auto} title="Kompiliert von selbst, sobald du eine Pause machst und gespeichert ist. Strg+S speichert und kompiliert sofort, auch wenn das hier aus ist." onClick={() => void projektEinstellen({ auto: !auto }).catch(melden)}><i />Automatisch</button>
    </>
  )
}

/** Direkt neben dem Titel: Liegt alles, was gerade zu sehen ist, auf der Platte? */
function Gespeichert() {
  const { art, text, hinweis } = useSpeicherstand()
  return <span className={`gespeichert ${art}`} role="img" aria-label={text} title={hinweis}><Symbol name={art === 'gut' ? 'haken' : 'punktVoll'} groesse={13} /><span>{text}</span></span>
}

function GitKnopf() {
  const u = useGit((s) => s.u)
  const n = anzahl(u), streit = !!u?.zusammenfuehren
  const titel = streit ? 'Der letzte Pull ist noch nicht abgeschlossen'
    : !u?.repository ? 'Git und GitHub'
      : [n ? `${n} ${n === 1 ? 'Datei' : 'Dateien'} seit dem letzten Commit geändert` : 'Alles eingecheckt', u.adresse && u.voraus && `${u.voraus} ${u.voraus === 1 ? 'Commit' : 'Commits'} noch nicht auf GitHub`].filter(Boolean).join(', ')
  return <button className="knopf" title={titel} onClick={() => werkzeugOeffnen('git')}><Symbol name="zweig" /><span className="wort">Git</span>{n > 0 && <span className={`marke ${streit ? 'streit' : ''}`}>{n}</span>}</button>
}

export function Kopfleiste() {
  const projekt = useProjekt((s) => s.projekt)!
  const zuletzt = useProjekt((s) => s.einstellungen.zuletzt)
  const andere = zuletzt.filter((p) => p !== projekt.pfad).slice(0, 10)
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
    <header className="kopf" {...ziehbar}>
      <span className="links">
      <button className="knopf startknopf" title="Zur Startseite" aria-label="Zur Startseite" onClick={() => void projektSchliessen().catch(melden)}><Logo /></button>
      <button className="knopf projekt" title={projekt.pfad} aria-haspopup="menu" aria-expanded={menue} onClick={() => setMenue(!menue)}>
        <h1>{projekt.name}</h1>
        <Symbol name="klappe" groesse={13} />
      </button>
      <Gespeichert />
      {menue && (
        <div className="menue" role="menu" data-tauri-drag-region="false" style={{ left: 56, top: 46, maxWidth: 420 }}>
          <button role="menuitem" onClick={() => void projektWaehlen()}>Ordner öffnen</button>
          {andere.length > 0 && (
            <div className="mehr">
              <button role="menuitem" aria-haspopup="menu" onClick={(e) => { e.stopPropagation(); e.currentTarget.focus() }}>Letzte Projekte<Symbol name="klappe" groesse={11} /></button>
              <div className="menue" role="menu" aria-label="Letzte Projekte">
                {andere.map((p) => <button key={p} role="menuitem" title={p} onClick={() => void projektOeffnen(p).catch(melden)}>{ordnername(p)} <small>{p}</small></button>)}
              </div>
            </div>
          )}
          <button role="menuitem" title="Öffnet Texwell noch einmal, für ein zweites Projekt" onClick={() => void rust.neuesFenster().catch(melden)}>Neues Fenster</button>
          <hr />
          <button role="menuitem" onClick={formatieren}>Datei formatieren <small>Strg+Alt+F</small></button>
          <button role="menuitem" onClick={alsZipExportieren}>Als ZIP exportieren</button>
          <button role="menuitem" onClick={alsVorlageSpeichern}>Als Vorlage speichern</button>
          <hr />
          <button role="menuitem" title="Dateien links, Text in der Mitte, PDF rechts. Deine Dateien ändern sich nicht." onClick={() => { andocken(); anordnungZuruecksetzen() }}>Fensteraufteilung auf Standard</button>
          <button role="menuitem" onClick={() => void projektSchliessen().catch(melden)}>Zur Startseite</button>
        </div>
      )}
      </span>
      <span className="mitte"><Kompilieren /></span>
      <span className="rechts">
        <button className="knopf" title="Frühere Stände des Projekts" onClick={() => werkzeugOeffnen('historie')}><Symbol name="uhr" /><span className="wort">Historie</span></button>
        <GitKnopf />
        <ClaudeKnopf />
        <button className="knopf" title="Einstellungen" aria-label="Einstellungen" onClick={() => werkzeugOeffnen('einstellungen')}><Symbol name="regler" /></button>
        <Fensterknoepfe />
      </span>
    </header>
  )
}
