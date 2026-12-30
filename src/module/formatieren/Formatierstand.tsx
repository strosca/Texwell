// In der Statusleiste: Ist die offene Datei ordentlich formatiert? Ein Klick bringt sie in Ordnung.
import { useEffect, useState } from 'react'
import { Symbol } from '../../gemeinsam/Symbol'
import { dokument, useCursor, useDokumente } from '../editor/dokumente'
import { useProjekt } from '../projekt/projekt'
import { formatieren, pruefen, type Befund } from './formatieren'

const PAUSE = 700

export function Formatierstand() {
  const an = useProjekt((s) => s.einstellungen.formatierHinweis) ?? true
  const { aktiv, offen, gespeichertUm } = useDokumente()
  const cursor = useCursor(), stand = offen[aktiv]
  const [befund, setBefund] = useState<Befund & { pfad: string }>({ pfad: '', stellen: 0, problem: '' })
  // Erst nach einer Pause, damit das Tippen nicht darauf wartet. Der Cursor bewegt sich bei jeder Änderung mit.
  useEffect(() => {
    if (!an) return
    const uhr = setTimeout(() => {
      const b = pruefen(aktiv)
      setBefund((alt) => (!b ? { pfad: '', stellen: 0, problem: '' } : alt.pfad === aktiv && alt.stellen === b.stellen && alt.problem === b.problem ? alt : { ...b, pfad: aktiv }))
    }, befund.pfad === aktiv ? PAUSE : 100)
    return () => clearTimeout(uhr)
  }, [an, aktiv, stand, cursor, gespeichertUm])
  if (!an || !aktiv || befund.pfad !== aktiv) return null
  const { stellen, problem } = befund
  if (!stellen && !problem) return <span className="teil formatierstand" title="Einzüge und Umbrüche dieser Datei sind ordentlich"><Symbol name="haken" groesse={13} className="gut" />Formatiert</span>
  const klick = () => {
    formatieren()
    if (problem) return
    setBefund({ pfad: aktiv, stellen: 0, problem: '' })
    dokument(aktiv)?.view.focus()
  }
  return (
    <button className="teil formatierstand" onClick={klick}
      title={problem ? `${problem} Klick springt zur Stelle.` : `Einzüge und Umbrüche in Ordnung bringen, ${stellen === 1 ? 'eine Stelle' : `${stellen} Stellen`} (Strg+Alt+F). Das PDF ändert sich dadurch nicht.`}>
      <i className={`ampel ${problem ? 'aus' : 'fund'}`} />{problem ? 'Nicht formatierbar' : 'Formatieren'}
    </button>
  )
}
