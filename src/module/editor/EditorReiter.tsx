import type { IDockviewPanelProps } from 'dockview-react'
import { useEffect, useRef, useState } from 'react'
import { melden } from '../../gemeinsam/meldung'
import { dateiOeffnen, reiterSchliessen } from '../../app/anordnung'
import { useProjekt } from '../projekt/projekt'
import { Dokument, useDokumente } from './dokumente'

/** Fragen und Hinweise zur Datei: Konflikt, gelöscht, nicht gespeichert, alter Entwurf. */
export function Dokumentbalken({ dok, pfad }: { dok: Dokument; pfad: string }) {
  const info = useDokumente((s) => s.offen[pfad])
  const versuchen = (tun: () => Promise<unknown>) => () => void tun().catch(melden)
  return (
    <div className="balkenstapel">
      {info?.zustand === 'konflikt' && (
        <div className="balken" role="alert">
          <span>Diese Datei wurde außerhalb von Texwell geändert, während du hier geschrieben hast. Welche Fassung gilt?</span>
          <button className="knopf" onClick={versuchen(() => dok.meineBehalten())}>Meine</button>
          <button className="knopf" onClick={versuchen(() => dok.neuLaden())}>Die von außen</button>
          <button className="knopf" onClick={versuchen(async () => dateiOeffnen(await dok.beideBehalten()))}>Beide behalten</button>
        </div>
      )}
      {info?.zustand === 'geloescht' && (
        <div className="balken" role="alert">
          <span>Diese Datei wurde außerhalb von Texwell gelöscht oder verschoben.</span>
          <button className="knopf" onClick={versuchen(() => dok.meineBehalten())}>Wieder anlegen</button>
          <button className="knopf" onClick={() => reiterSchliessen(pfad)}>Reiter schließen</button>
        </div>
      )}
      {info?.fehler && <div className="balken" role="alert"><span>Nicht gespeichert. {info.fehler} Texwell versucht es weiter, dein Text ist als Entwurf gesichert.</span></div>}
      {info?.entwurf && (
        <div className="balken" role="alert">
          <span>Vom letzten Mal gibt es einen Stand, der nicht gespeichert wurde.</span>
          <button className="knopf" onClick={() => dok.entwurfUebernehmen()}>Wiederherstellen</button>
          <button className="knopf" onClick={() => dok.entwurfVerwerfen()}>Verwerfen</button>
        </div>
      )}
    </div>
  )
}

export function EditorReiter({ params, api }: IDockviewPanelProps<{ pfad: string }>) {
  const halter = useRef<HTMLDivElement>(null)
  const [dok, setDok] = useState<Dokument | null>(null)

  useEffect(() => {
    const projekt = useProjekt.getState().projekt!.pfad
    let weg = false
    Dokument.oeffnen(projekt, params.pfad).then(
      (d) => {
        if (weg) return
        halter.current!.replaceChildren(d.view.dom)
        d.view.requestMeasure()
        if (api.isActive) d.view.focus()
        setDok(d)
      },
      (e) => {
        if (weg) return
        melden(`${params.pfad}: ${e}`)
        reiterSchliessen(params.pfad)
      },
    )
    return () => { weg = true }
  }, [])

  useEffect(() => {
    const a = api.onDidActiveChange((e) => e.isActive && dok?.view.focus())
    return () => a.dispose()
  }, [dok, api])

  return (
    <div className="editor">
      {dok && <Dokumentbalken dok={dok} pfad={params.pfad} />}
      <div className="halter" ref={halter} />
    </div>
  )
}
