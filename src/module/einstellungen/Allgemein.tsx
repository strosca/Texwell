// Einstellungen, die für die ganze App gelten. Stehen auch auf der Startseite.
import { getVersion } from '@tauri-apps/api/app'
import { open } from '@tauri-apps/plugin-dialog'
import { useEffect, useState } from 'react'
import { zoomen } from '../../app/zoom'
import { melden } from '../../gemeinsam/meldung'
import { rust } from '../../gemeinsam/rust'
import { Symbol } from '../../gemeinsam/Symbol'
import { AKZENTE, THEMEN } from '../../theme/themen'
import { AUTOSAVE } from '../editor/dokumente'
import { akzentWaehlen, autosaveWaehlen, themaWaehlen, useProjekt } from '../projekt/projekt'
import { dauer } from '../../app/speicherstand'

const ZEITEN = [1, 3, 5, 10, 30, 60, 120, 300]

function Themen() {
  const thema = useProjekt((s) => s.einstellungen.thema)
  return (
    <div className="themen" role="radiogroup" aria-label="Theme">
      <button role="radio" aria-checked={!thema} className="themenwahl" onClick={() => themaWaehlen(null)}>
        <span className="probe halb"><i data-thema="hell" /><i data-thema="dunkel" /></span>Wie Windows
      </button>
      {THEMEN.map((t) => (
        <button key={t.id} role="radio" aria-checked={thema === t.id} className="themenwahl" onClick={() => themaWaehlen(t.id)}>
          <span className="probe" data-thema={t.id}><i><b className="befehl" /><b className="argument" /><b className="mathe" /><b className="text" /></i></span>
          {t.name}
        </button>
      ))}
    </div>
  )
}

function Akzente() {
  const akzent = useProjekt((s) => s.einstellungen.akzent) ?? null
  return (
    <div className="akzente" role="radiogroup" aria-label="Akzentfarbe">
      {[{ id: null, name: 'Vom Theme' }, ...AKZENTE].map((a) => (
        <button key={a.name} role="radio" aria-checked={akzent === a.id} title={a.name} className="akzentwahl" onClick={() => akzentWaehlen(a.id)}><i data-akzent={a.id ?? undefined} />{a.name}</button>
      ))}
    </div>
  )
}

export function Allgemein() {
  const autosave = useProjekt((s) => s.einstellungen.autosave) ?? AUTOSAVE
  const zoom = useProjekt((s) => s.einstellungen.zoom) ?? 100
  const hinweis = useProjekt((s) => s.einstellungen.formatierHinweis) ?? true
  const hinweisSetzen = () => {
    useProjekt.setState((s) => ({ einstellungen: { ...s.einstellungen, formatierHinweis: !hinweis } }))
    void rust.formatierHinweisMerken(!hinweis).catch(melden)
  }
  const [ordner, setOrdner] = useState('')
  const [version, setVersion] = useState('')
  useEffect(() => {
    void rust.arbeitsordner().then(setOrdner).catch(melden)
    void getVersion().then(setVersion).catch(() => {})
  }, [])
  const waehlen = async () => {
    const pfad = await open({ directory: true, title: 'Ordner für neue Projekte wählen' })
    if (!pfad) return
    await rust.arbeitsordnerMerken(pfad)
    setOrdner(pfad)
  }
  return (
    <>
      <section>
        <h2>Aussehen</h2>
        <h3>Akzentfarbe der App</h3>
        <Akzente />
        <h3>Theme</h3>
        <Themen />
        <div className="regel">
          <span>Größe der Oberfläche<small>Auch mit Strg und Plus oder Minus.</small></span>
          <span className="stufen">
            <button className="knopf" aria-label="Kleiner" onClick={() => zoomen(-1)}><Symbol name="minus" /></button>
            <button className="knopf" title="Zurück auf 100 %" onClick={() => zoomen(0)}>{zoom} %</button>
            <button className="knopf" aria-label="Größer" onClick={() => zoomen(1)}><Symbol name="neu" /></button>
          </span>
        </div>
      </section>
      <section>
        <h2>Allgemein</h2>
        <div className="regel">
          <span>Ordner für neue Projekte<small>{ordner}</small></span>
          <button className="knopf zweit" onClick={() => void waehlen().catch(melden)}>Ändern</button>
        </div>
        <div className="regel">
          <span>Von selbst speichern<small>Strg+S speichert sofort. Auch nach einem Absturz geht nichts verloren.</small></span>
          <span className="stufen">
            <select aria-label="Wann Texwell speichert" value={autosave.art} onChange={(e) => autosaveWaehlen({ ...autosave, art: e.target.value as 'pause' | 'takt' })}>
              <option value="pause">Nach einer Pause von</option>
              <option value="takt">Regelmäßig alle</option>
            </select>
            <select aria-label="Zeit bis zum Speichern" value={autosave.sekunden} onChange={(e) => autosaveWaehlen({ ...autosave, sekunden: Number(e.target.value) })}>
              {ZEITEN.map((z) => <option key={z} value={z}>{dauer(z)}</option>)}
            </select>
          </span>
        </div>
        <label>
          <span>Formatieren in der Statusleiste<small>Zeigt, ob die offene Datei ordentlich ist. Ein Klick räumt auf. Strg+Alt+F geht immer.</small></span>
          <input type="checkbox" checked={hinweis} onChange={hinweisSetzen} />
        </label>
        {version && <p><small>Texwell {version}</small></p>}
      </section>
    </>
  )
}
