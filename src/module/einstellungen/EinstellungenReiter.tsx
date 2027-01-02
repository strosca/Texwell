import { useEffect, useState } from 'react'
import { fragen } from '../../gemeinsam/Frage'
import { melden } from '../../gemeinsam/meldung'
import type { Engine, Projekteinstellungen } from '../../gemeinsam/rust'
import { projektEinstellen, useKompilieren, zielBestimmen } from '../kompilieren/kompilieren'
import { durchsehen } from '../privat/privat'
import { beenden, verbieten } from '../claude/chat'
import { projekteinstellungen, useProjekt } from '../projekt/projekt'
import { hauptdateiRaten } from '../projekt/index'
import { Allgemein } from './Allgemein'
import { Spracheinstellungen } from '../sprache/Spracheinstellungen'
import { texte } from '../projekt/texte'

const ENGINES: Record<Engine, string> = { pdflatex: 'pdfLaTeX', xelatex: 'XeLaTeX', lualatex: 'LuaLaTeX' }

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
      text: 'Dieses Projekt darf dann beim Kompilieren beliebige Programme auf deinem PC ausführen, auch über eine latexmkrc. Manche Pakete wie minted brauchen das. Erlaube es nur, wenn du allen Dateien im Projekt vertraust. Claude ist solange gesperrt, denn über Programme käme es an andere Dateien.',
      ja: 'Erlauben',
      tun: async () => { await beenden(); await projektEinstellen({ shellEscape: true }) },
    })
  }
  return (
    <div className="einstellungen">
      <Allgemein />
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
          <span>Automatisch kompilieren<small>In Schreibpausen, sobald gespeichert ist. Ist eine Formel oder Klammer noch offen, wartet Texwell länger. Strg+S speichert und kompiliert immer sofort.</small></span>
          <input type="checkbox" checked={e.auto} onChange={() => setzen({ auto: !e.auto })} />
        </label>
        <label>
          <span>Schneller kompilieren<small>Merkt sich fertige Diagramme und, mit pdfLaTeX, die geladenen Pakete, bis sich etwas daran ändert. „Neu aufbauen“ in der Fehlerliste beginnt von vorn.</small></span>
          <input type="checkbox" checked={e.merken} onChange={() => setzen({ merken: !e.merken })} />
        </label>
        <label>
          <span>Programme starten erlauben<small>„shell-escape“. Nur für Pakete wie minted nötig.</small></span>
          <input type="checkbox" checked={e.shellEscape} onChange={shell} />
        </label>
        {e.claudeKopie && (
          <div className="regel">
            <span>Claude hat Zugriff auf eine Kopie dieses Projekts<small>Private Angaben sind darin ersetzt. Zurücknehmen beendet Claude sofort und löscht die Kopie.</small></span>
            <button className="knopf zweit" onClick={() => void durchsehen('ansehen').catch(melden)}>Private Angaben</button>
            <button className="knopf zweit" onClick={() => void verbieten().catch(melden)}>Zurücknehmen</button>
          </div>
        )}
      </section>
      <Spracheinstellungen />
      <section>
        <h2>LaTeX</h2>
        <p>{tex ? <>Texwell benutzt TeX Live unter <code>{tex}</code>. Fehlende Pakete kommen dort hinein.</> : tex === null ? 'LaTeX ist noch nicht eingerichtet. Den Knopf dafür findest du im Reiter „PDF“.' : 'Texwell sucht TeX Live'}</p>
      </section>
    </div>
  )
}
