import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { useEffect } from 'react'
import { FrageDialog } from '../gemeinsam/Frage'
import { melden, useMeldung } from '../gemeinsam/meldung'
import { Logo, Symbol } from '../gemeinsam/Symbol'
import { allesAbgleichen, allesSichern } from '../module/editor/dokumente'
import { baumLaden, projektOeffnen, projektVergessen, projektWaehlen, starten, useProjekt } from '../module/projekt/projekt'
import { Slots } from './Slots'
import { Kopfleiste, ordnername } from './Kopfleiste'

const abgleichen = () => {
  void baumLaden().catch(() => {})
  void allesAbgleichen()
}

function Startseite() {
  const zuletzt = useProjekt((s) => s.einstellungen.zuletzt)
  return (
    <main className="start">
      <Logo groesse={56} />
      <h1>Texwell</h1>
      <button className="knopf haupt" onClick={() => void projektWaehlen()}>Ordner öffnen</button>
      {zuletzt.length > 0 && (
        <section className="zuletzt" aria-label="Zuletzt geöffnet">
          {zuletzt.map((p) => (
            <div className="eintrag" key={p}>
              <button onClick={() => void projektOeffnen(p).catch(melden)}><b>{ordnername(p)}</b><small>{p}</small></button>
              <button className="knopf" title="Aus der Liste entfernen" aria-label={`${ordnername(p)} aus der Liste entfernen`} onClick={() => void projektVergessen(p)}><Symbol name="zu" groesse={12} /></button>
            </div>
          ))}
        </section>
      )}
    </main>
  )
}

export function App() {
  const { bereit, projekt } = useProjekt()
  const meldung = useMeldung((s) => s.text)
  useEffect(() => {
    void starten()
    const fenster = getCurrentWindow()
    const abmelden = [
      listen<string>('projekt-geaendert', (e) => e.payload === useProjekt.getState().projekt?.pfad && abgleichen()),
      fenster.onCloseRequested(async (e) => {
        e.preventDefault()
        // Auch wenn das Speichern hängt, soll sich das Fenster schließen lassen.
        await Promise.race([allesSichern(), new Promise((ok) => setTimeout(ok, 5000))]).catch(() => {})
        await fenster.destroy()
      }),
    ]
    addEventListener('focus', abgleichen)
    return () => {
      removeEventListener('focus', abgleichen)
      abmelden.forEach((a) => void a.then((f) => f()))
    }
  }, [])
  return (
    <div className="app">
      {projekt && <Kopfleiste />}
      {meldung && (
        <div className="meldung" role="status">
          <span className="fuellung">{meldung}</span>
          <button className="knopf" aria-label="Meldung schließen" onClick={() => useMeldung.setState({ text: '' })}><Symbol name="zu" groesse={12} /></button>
        </div>
      )}
      {projekt ? <Slots key={projekt.pfad} /> : bereit && <Startseite />}
      <FrageDialog />
    </div>
  )
}
