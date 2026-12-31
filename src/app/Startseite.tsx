// Erste Seite nach dem Start: zuletzt geöffnete Projekte und ein neues Projekt aus einer Vorlage.
import { open } from '@tauri-apps/plugin-dialog'
import { useEffect, useState } from 'react'
import { fragen } from '../gemeinsam/Frage'
import { melden } from '../gemeinsam/meldung'
import { ordnername } from '../gemeinsam/ordnername'
import { rust, type Vorlage } from '../gemeinsam/rust'
import { Logo, Symbol } from '../gemeinsam/Symbol'
import { projektOeffnen, projektVergessen, projektWaehlen, useProjekt } from '../module/projekt/projekt'
import { Allgemein } from '../module/einstellungen/Allgemein'
import { Fensterleiste } from './Fensterleiste'
import { importieren, vorlageLoeschen, zipOeffnen } from '../module/vorlagen/vorlagen'
import { wordOeffnen } from '../module/word/word'

const ordnerDavor = (pfad: string) => pfad.replace(/[\\/][^\\/]+[\\/]?$/, '')

function NeuesProjekt() {
  const [vorlagen, setVorlagen] = useState<Vorlage[]>([])
  const [wahl, setWahl] = useState('Leeres Projekt')
  const [name, setName] = useState('')
  const [ordner, setOrdner] = useState('')
  const [fehler, setFehler] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const laden = () => rust.vorlagen().then(setVorlagen).catch(melden)
  useEffect(() => {
    void laden()
    void rust.arbeitsordner().then(setOrdner).catch(melden)
  }, [])
  const schluessel = (v: Vorlage) => (v.eigene ? `eigene/${v.name}` : v.name)
  const vorlage = vorlagen.find((v) => schluessel(v) === wahl) ?? vorlagen[0]

  const anlegen = async () => {
    if (!vorlage) return
    setLaeuft(true)
    setFehler('')
    try {
      await projektOeffnen(await rust.projektAnlegen(ordner, name.trim(), vorlage.name, vorlage.eigene))
    } catch (e) {
      setFehler(String(e))
    }
    setLaeuft(false)
  }
  const ordnerWaehlen = async () => {
    const pfad = await open({ directory: true, title: 'Ordner für neue Projekte wählen' })
    if (!pfad) return
    await rust.arbeitsordnerMerken(pfad)
    setOrdner(pfad)
  }
  const importiert = (v: string) => void laden().then(() => setWahl(`eigene/${v}`))
  return (
    <section className="karte" aria-labelledby="neu">
      <h2 id="neu">Neues Projekt</h2>
      <form onSubmit={(e) => { e.preventDefault(); void anlegen() }}>
        <input autoFocus aria-label="Name des Projekts" placeholder="Name, zum Beispiel Bachelorarbeit" value={name} spellCheck={false} onChange={(e) => { setName(e.target.value); setFehler('') }} />
        <button className="knopf haupt" disabled={!name.trim() || !ordner || laeuft}>Anlegen</button>
      </form>
      <div className="falsch" role="alert">{fehler}</div>
      <div className="vorlagen" role="radiogroup" aria-label="Vorlage">
        {vorlagen.map((v) => (
          <div key={schluessel(v)} className="vorlage">
            <button role="radio" aria-checked={v === vorlage} onClick={() => setWahl(schluessel(v))}><b>{v.name}</b><small>{v.beschreibung}</small></button>
            {v.eigene && <button className="knopf weg" title="Vorlage löschen" aria-label={`Vorlage ${v.name} löschen`} onClick={() => vorlageLoeschen(v.name, () => void laden())}><Symbol name="zu" groesse={11} /></button>}
          </div>
        ))}
      </div>
      <div className="zeile-knoepfe">
        <span>Vorlage importieren:</span>
        <button className="knopf zweit" onClick={() => void importieren('ordner', importiert).catch(melden)}>Ordner …</button>
        <button className="knopf zweit" onClick={() => void importieren('zip', importiert).catch(melden)}>ZIP-Datei …</button>
      </div>
      <p className="ort"><span title={ordner}>Neue Projekte liegen in <b>{ordner}</b></span><button className="knopf zweit" onClick={() => void ordnerWaehlen().catch(melden)}>Ändern …</button></p>
    </section>
  )
}

function Zuletzt() {
  const zuletzt = useProjekt((s) => s.einstellungen.zuletzt)
  const loeschen = (p: string) => fragen({ titel: 'Aus der Liste entfernen?', text: `„${ordnername(p)}“ verschwindet nur aus dieser Liste. Der Ordner bleibt, wo er ist.`, ja: 'Entfernen', tun: () => projektVergessen(p) })
  return (
    <section className="karte zuletzt" aria-label="Zuletzt geöffnet">
      <h2>Zuletzt geöffnet</h2>
      <div className="eintraege">
        {zuletzt.map((p) => (
          <div className="eintrag" key={p}>
            <button title={p} onClick={() => void projektOeffnen(p).catch(melden)}><b>{ordnername(p)}</b><small>{ordnerDavor(p)}</small></button>
            <button className="knopf" title="Aus der Liste entfernen" aria-label={`${ordnername(p)} aus der Liste entfernen`} onClick={() => loeschen(p)}><Symbol name="zu" groesse={12} /></button>
          </div>
        ))}
        {!zuletzt.length && <p className="nichts">Noch kein Projekt geöffnet.</p>}
      </div>
      <div className="zeile-knoepfe">
        <button className="knopf zweit" onClick={() => void projektWaehlen()}><Symbol name="ordner" />Ordner öffnen …</button>
        <button className="knopf zweit" title="Zum Beispiel ein Export aus Overleaf" onClick={() => void zipOeffnen().catch(melden)}><Symbol name="laden" />ZIP-Datei öffnen …</button>
        <button className="knopf zweit" title="Wird zu einem LaTeX-Projekt mit Bildern" onClick={() => void wordOeffnen().catch(melden)}><Symbol name="datei" />Word-Datei öffnen …</button>
      </div>
    </section>
  )
}

export function Startseite() {
  const [einstellen, setEinstellen] = useState(false)
  return (
    <>
    <Fensterleiste>
      <button className="knopf" onClick={() => setEinstellen(!einstellen)}><Symbol name={einstellen ? 'zu' : 'regler'} />{einstellen ? 'Schließen' : 'Einstellungen'}</button>
    </Fensterleiste>
    <main className="start">
      <header><Logo groesse={40} /><h1>Texwell</h1></header>
      {einstellen ? <div className="einstellungen"><Allgemein /></div> : <div className="spalten"><Zuletzt /><NeuesProjekt /></div>}
    </main>
    </>
  )
}
