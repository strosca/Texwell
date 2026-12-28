import { DockviewReact, type DockviewTheme, type IDockviewPanelHeaderProps, type IDockviewPanelProps } from 'dockview-react'
import { useEffect, useState } from 'react'
import { Symbol } from '../gemeinsam/Symbol'
import { ClaudeReiter } from '../module/claude/ClaudeReiter'
import { Dateibaum } from '../module/dateien/Dateibaum'
import { useDokumente } from '../module/editor/dokumente'
import { EditorReiter } from '../module/editor/EditorReiter'
import { GliederungReiter } from '../module/editor/GliederungReiter'
import { EinstellungenReiter } from '../module/einstellungen/EinstellungenReiter'
import { PdfReiter } from '../module/pdf/PdfReiter'
import { SuchReiter } from '../module/suche/SuchReiter'
import { anordnungBereit, anordnungWeg, reiterSchliessen, werkzeugSchliessen, type Werkzeug } from './anordnung'

const inhalte: Record<string, React.FunctionComponent<IDockviewPanelProps<any>>> = {
  dateien: Dateibaum,
  gliederung: GliederungReiter,
  pdf: PdfReiter,
  claude: ClaudeReiter,
  datei: EditorReiter,
  suche: SuchReiter,
  einstellungen: EinstellungenReiter,
  leer: () => <div className="leer"><p>Wähle links eine Datei aus.</p></div>,
}

function Reiter({ api, params }: IDockviewPanelHeaderProps<{ pfad?: string; werkzeug?: Werkzeug }>) {
  const [titel, setTitel] = useState(api.title)
  const zustand = useDokumente((s) => (params.pfad ? s.offen[params.pfad]?.zustand : undefined))
  useEffect(() => {
    const t = api.onDidTitleChange((e) => setTitel(e.title))
    return () => t.dispose()
  }, [api])
  if (!params.pfad && !params.werkzeug) return <div className="reiter">{titel}</div>
  const schliessen = () => (params.werkzeug ? werkzeugSchliessen(params.werkzeug) : reiterSchliessen(params.pfad!))
  return (
    <div className="reiter datei" title={params.pfad} onAuxClick={(e) => e.button === 1 && schliessen()}>
      {titel}
      {zustand === 'offen' && <span className="punkt" title="Wird gleich gespeichert" />}
      {zustand && !['offen', 'sauber'].includes(zustand) && <span className="punkt schlecht" title="Nicht gespeichert" />}
      <button className="zu" aria-label={`${titel} schließen`} onPointerDown={(e) => e.stopPropagation()} onClick={schliessen}>
        <Symbol name="zu" groesse={11} />
      </button>
    </div>
  )
}

// Fest außerhalb der Komponente: Ein neues Objekt bei jedem Zeichnen setzt in Dockview die Breiten zurück, auch mitten im Ziehen.
const koepfe = { reiter: Reiter }
const thema: DockviewTheme = { name: 'texwell', className: 'dv-texwell', gap: 8, dndPanelOverlay: 'group' }

export function Slots() {
  useEffect(() => anordnungWeg, [])
  return (
    <div className="anordnung">
      <DockviewReact
        components={inhalte}
        tabComponents={koepfe}
        theme={thema}
        defaultRenderer="always"
        disableFloatingGroups
        onReady={(e) => anordnungBereit(e.api)}
      />
    </div>
  )
}
