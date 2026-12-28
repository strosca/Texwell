import { useEffect, useState } from 'react'
import { Logo, Symbol, type SymbolName } from '../gemeinsam/Symbol'
import { useDokumente } from '../module/editor/dokumente'
import { projektOeffnen, projektSchliessen, projektWaehlen, themaWechseln, useProjekt } from '../module/projekt/projekt'
import { melden } from '../gemeinsam/meldung'
import { BEREICHE, anordnungZuruecksetzen, bereichUmschalten, useSichtbar, type Bereich } from './anordnung'

const SYMBOLE: Record<Bereich, SymbolName> = { dateien: 'ordner', gliederung: 'gliederung', pdf: 'datei', claude: 'chat' }
export const ordnername = (pfad: string) => pfad.split(/[\\/]/).filter(Boolean).pop() ?? pfad

function Speicherstand() {
  const offen = useDokumente((s) => s.offen)
  const um = useDokumente((s) => s.gespeichertUm)
  const zustaende = Object.values(offen).map((o) => o.zustand)
  if (zustaende.some((z) => z !== 'sauber' && z !== 'offen')) return <span className="stand schlecht">nicht alles gespeichert</span>
  if (zustaende.includes('offen')) return <span className="stand">speichert …</span>
  return um && <span className="stand">gespeichert {um.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</span>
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
    addEventListener('click', weg)
    addEventListener('keydown', taste)
    return () => {
      removeEventListener('click', weg)
      removeEventListener('keydown', taste)
    }
  }, [menue])
  return (
    <header className="kopf">
      <Logo />
      <button className="knopf projekt" title={projekt.pfad} aria-haspopup="menu" aria-expanded={menue} onClick={() => setMenue(!menue)}>
        <h1>{projekt.name}</h1>
        <Symbol name="klappe" groesse={13} />
      </button>
      {menue && (
        <div className="menue" role="menu" style={{ left: 44, top: 46, maxWidth: 420 }}>
          {zuletzt.filter((p) => p !== projekt.pfad).slice(0, 6).map((p) => (
            <button key={p} role="menuitem" title={p} onClick={() => void projektOeffnen(p).catch(melden)}>{ordnername(p)} <small>{p}</small></button>
          ))}
          <button role="menuitem" onClick={() => void projektWaehlen()}>Anderen Ordner öffnen …</button>
          <button role="menuitem" onClick={() => void projektSchliessen()}>Projekt schließen</button>
        </div>
      )}
      <Speicherstand />
      <span className="fuellung" />
      {(Object.keys(BEREICHE) as Bereich[]).map((id) => (
        <button key={id} className="knopf" aria-pressed={sichtbar[id]} title={`${BEREICHE[id]} ein- oder ausklappen`} onClick={() => bereichUmschalten(id)}>
          <Symbol name={SYMBOLE[id]} />{BEREICHE[id]}
        </button>
      ))}
      <button className="knopf" title="Anordnung zurücksetzen" aria-label="Anordnung zurücksetzen" onClick={anordnungZuruecksetzen}><Symbol name="slots" /></button>
      <button className="knopf" title="Hell oder dunkel" aria-label="Hell oder dunkel" onClick={themaWechseln}><Symbol name="mond" /></button>
    </header>
  )
}
