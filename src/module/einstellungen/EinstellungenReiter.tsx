import { useEffect, useState } from 'react'
import { fragen } from '../../gemeinsam/Frage'
import { melden } from '../../gemeinsam/meldung'
import type { Engine, Projekteinstellungen } from '../../gemeinsam/rust'
import { THEMEN } from '../../theme/themen'
import { projektEinstellen, useKompilieren, zielBestimmen } from '../kompilieren/kompilieren'
import { projekteinstellungen, themaWaehlen, useProjekt } from '../projekt/projekt'
import { hauptdateiRaten } from '../projekt/index'
import { Spracheinstellungen } from '../sprache/Spracheinstellungen'
import { texte } from '../projekt/texte'

const ENGINES: Record<Engine, string> = { pdflatex: 'pdfLaTeX', xelatex: 'XeLaTeX', lualatex: 'LuaLaTeX' }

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

export function EinstellungenReiter() {
  useProjekt((s) => s.einstellungen.projekte)
  const e = projekteinstellungen()
  const baum = useProjekt((s) => s.baum)
  const { tex, engine } = useKompilieren()
  const [wahl, setWahl] = useState<{ dateien: string[]; erkannt: string | null }>({ dateien: [], erkannt: null })
  useEffect(() => {
    let weg = false
    void Promise.all([texte(), zielBestimmen()]).then(([alle, ziel]) => {
      if (weg) return
      // Zur Wahl stehen nur Dateien, die für sich allein kompilieren können.
      const dateien = alle.filter((t) => hauptdateiRaten([t])).map((t) => t.pfad)
      setWahl({ dateien, erkannt: ziel.erkannt })
    }).catch(melden)
    return () => { weg = true }
  }, [baum])
  const setzen = (werte: Partial<Projekteinstellungen>) => void projektEinstellen(werte).catch(melden)
  const shell = () => {
    if (e.shellEscape) return setzen({ shellEscape: false })
    fragen({
      titel: 'Programme starten erlauben?',
      text: 'Dieses Projekt darf dann beim Kompilieren beliebige Programme auf deinem PC ausführen, auch über eine latexmkrc. Manche Pakete wie minted brauchen das. Erlaube es nur, wenn du allen Dateien im Projekt vertraust.',
      ja: 'Erlauben',
      tun: () => projektEinstellen({ shellEscape: true }),
    })
  }
  return (
    <div className="einstellungen">
      <section>
        <h2>Aussehen</h2>
        <Themen />
      </section>
      <section>
        <h2>Dieses Projekt</h2>
        <label>
          <span>Hauptdatei<small>Aus dieser Datei entsteht das PDF.</small></span>
          <select value={e.haupt ?? ''} onChange={(ev) => setzen({ haupt: ev.target.value || null })}>
            <option value="">Automatisch{wahl.erkannt ? ` (${wahl.erkannt})` : ''}</option>
            {[...new Set([...wahl.dateien, ...(e.haupt ? [e.haupt] : [])])].map((p) => <option key={p}>{p}</option>)}
          </select>
        </label>
        <label>
          <span>Engine<small>XeLaTeX und LuaLaTeX können Schriften aus Windows benutzen.</small></span>
          <select value={e.engine ?? ''} onChange={(ev) => setzen({ engine: (ev.target.value || null) as Engine | null })}>
            <option value="">Automatisch{e.engine ? '' : ` (${ENGINES[engine]})`}</option>
            {Object.entries(ENGINES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label>
          <span>Automatisch kompilieren<small>Nach jedem Speichern, etwa eine Sekunde nach dem Tippen.</small></span>
          <input type="checkbox" checked={e.auto} onChange={() => setzen({ auto: !e.auto })} />
        </label>
        <label>
          <span>Diagramme merken<small>Zeichnet TikZ- und pgfplots-Diagramme nur neu, wenn sich etwas daran ändert. „Neu aufbauen“ in der Fehlerliste zeichnet alle neu.</small></span>
          <input type="checkbox" checked={e.merken} onChange={() => setzen({ merken: !e.merken })} />
        </label>
        <label>
          <span>Programme starten erlauben<small>„shell-escape“. Nur für Pakete wie minted nötig.</small></span>
          <input type="checkbox" checked={e.shellEscape} onChange={shell} />
        </label>
      </section>
      <Spracheinstellungen />
      <section>
        <h2>LaTeX</h2>
        <p>{tex ? <>Texwell benutzt TeX Live unter <code>{tex}</code>. Fehlende Pakete kommen dort hinein.</> : tex === null ? 'LaTeX ist noch nicht eingerichtet. Den Knopf dafür findest du im Reiter „PDF“.' : 'Texwell sucht TeX Live …'}</p>
      </section>
    </div>
  )
}
