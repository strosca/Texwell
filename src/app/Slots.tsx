import { DockviewReact, type DockviewTheme, type IDockviewHeaderActionsProps, type IDockviewPanelHeaderProps, type IDockviewPanelProps } from 'dockview-react'
import { useEffect, useState } from 'react'
import { Symbol } from '../gemeinsam/Symbol'
import { ClaudeSlot } from '../module/claude/ClaudeSlot'
import { Dateibaum } from '../module/dateien/Dateibaum'
import { useDokumente } from '../module/editor/dokumente'
import { GliederungReiter } from '../module/editor/GliederungReiter'
import { EinstellungenReiter } from '../module/einstellungen/EinstellungenReiter'
import { GitReiter } from '../module/git/GitReiter'
import { HistorieReiter } from '../module/historie/HistorieReiter'
import { PdfReiter, PdfSeite, PdfWerkzeuge } from '../module/pdf/PdfReiter'
import { DateiReiter } from '../module/vorschau/DateiReiter'
import { anordnungBereit, anordnungWeg, claudeSlotWeg, reiterSchliessenFragen, werkzeugSchliessen, type Werkzeug } from './anordnung'

const inhalte: Record<string, React.FunctionComponent<IDockviewPanelProps<any>>> = {
  dateien: Dateibaum,
  gliederung: GliederungReiter,
  pdf: PdfReiter,
  claude: () => null, // wie „suche“ nur für früher gemerkte Anordnungen
  'claude-slot': ClaudeSlot,
  datei: DateiReiter,
  suche: () => null,
  einstellungen: EinstellungenReiter,
  historie: HistorieReiter,
  git: GitReiter,
  leer: () => <div className="leer"><p>Wähle links eine Datei aus.</p></div>,
}

function Reiter({ api, params }: IDockviewPanelHeaderProps<{ pfad?: string; werkzeug?: Werkzeug }>) {
  const [titel, setTitel] = useState(api.title)
  const zustand = useDokumente((s) => (params.pfad ? s.offen[params.pfad]?.zustand : undefined))
  const manuell = useDokumente((s) => (params.pfad ? s.offen[params.pfad]?.manuell : false))
  useEffect(() => {
    const t = api.onDidTitleChange((e) => setTitel(e.title))
    return () => t.dispose()
  }, [api])
  if (!params.pfad && !params.werkzeug) return <div className="reiter">{titel}</div>
  const schliessen = () => (params.werkzeug as string === 'claude-slot' ? claudeSlotWeg() : params.werkzeug ? werkzeugSchliessen(params.werkzeug) : reiterSchliessenFragen(params.pfad!))
  return (
    <div className="reiter datei" title={params.pfad} onAuxClick={(e) => e.button === 1 && schliessen()}>
      {titel}
      {zustand === 'offen' && <span className="punkt" title={manuell ? 'Noch nicht gespeichert (Strg+S)' : 'Wird bald von selbst gespeichert, mit Strg+S sofort'} />}
      {zustand && !['offen', 'sauber'].includes(zustand) && <span className="punkt schlecht" title="Nicht gespeichert" />}
      <button className="zu" aria-label={`${titel} schließen`} onPointerDown={(e) => e.stopPropagation()} onClick={schliessen}>
        <Symbol name="zu" groesse={11} />
      </button>
    </div>
  )
}

// Fest außerhalb der Komponente: Ein neues Objekt bei jedem Zeichnen setzt in Dockview die Breiten zurück, auch mitten im Ziehen.
const koepfe = { reiter: Reiter }
/** Die Leiste des PDFs liegt in der Zeile seines Reiters, das spart eine Zeile. */
const KopfLinks = ({ activePanel }: IDockviewHeaderActionsProps) => (activePanel?.id === 'pdf' ? <PdfSeite /> : null)
const KopfRechts = ({ activePanel }: IDockviewHeaderActionsProps) => (activePanel?.id === 'pdf' ? <PdfWerkzeuge /> : null)
const thema: DockviewTheme = { name: 'texwell', className: 'dv-texwell', gap: 8, dndPanelOverlay: 'group' }

export function Slots() {
  useEffect(() => anordnungWeg, [])
  return (
    <div className="anordnung">
      <DockviewReact
        components={inhalte}
        tabComponents={koepfe}
        leftHeaderActionsComponent={KopfLinks}
        rightHeaderActionsComponent={KopfRechts}
        theme={thema}
        defaultRenderer="always"
        disableFloatingGroups
        onReady={(e) => anordnungBereit(e.api)}
      />
    </div>
  )
}
