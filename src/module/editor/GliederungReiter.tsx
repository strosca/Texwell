import { useDeferredValue, useEffect, useState } from 'react'
import { melden } from '../../gemeinsam/meldung'
import { useKompilieren, zielBestimmen } from '../kompilieren/kompilieren'
import { zeileImPdf } from '../pdf/PdfReiter'
import { useProjekt } from '../projekt/projekt'
import { texte } from '../projekt/texte'
import { useDokumente } from './dokumente'
import { gliederung, type Punkt } from './gliederung'
import { springen } from './springen'

/** Gehört die offene Datei zum Dokument, steht hier das ganze Dokument. So bleibt die Gliederung beim Springen stehen. */
async function berechnen(aktiv: string): Promise<Punkt[]> {
  const [alle, { haupt }] = await Promise.all([texte(), zielBestimmen()])
  if (haupt) {
    const ganz = gliederung(haupt, alle)
    if (!aktiv || !/\.(tex|ltx)$/i.test(aktiv) || ganz.dateien.has(aktiv)) return ganz.punkte
  }
  return gliederung(aktiv, alle).punkte
}

export function GliederungReiter() {
  const aktiv = useDokumente((s) => s.aktiv)
  // Jeder Schnappschuss ist ein neues Objekt, auch direkt nach dem Laden.
  const stand = useDeferredValue(useDokumente((s) => s.offen))
  const gespeichert = useDokumente((s) => s.gespeichertUm)
  const baum = useProjekt((s) => s.baum)
  const haupt = useKompilieren((s) => s.haupt)
  const [punkte, setPunkte] = useState<Punkt[] | null>(null)
  useEffect(() => {
    let weg = false
    const uhr = setTimeout(() => void berechnen(aktiv).then((p) => !weg && setPunkte(p)).catch(() => {}), punkte ? 150 : 0)
    return () => { weg = true; clearTimeout(uhr) }
  }, [aktiv, stand, gespeichert, baum, haupt])
  if (!punkte) return null
  if (!punkte.length) return <div className="leer"><p>Hier erscheinen die Überschriften deines Dokuments.</p></div>
  return (
    <nav className="baum" aria-label="Gliederung">
      <div className="liste">
        {punkte.map((p, i) => (
          <button key={i} className={`zeile ${p.pfad === aktiv ? '' : 'woanders'}`} style={{ paddingLeft: 10 + p.tiefe * 14 }} title={`${p.nummer} ${p.titel}`.trim() + `\n${p.pfad}`} onClick={() => {
            void springen(p.pfad, p.zeile).catch(melden)
            // Neue Überschriften stehen noch nicht im PDF, dann bleibt es, wo es ist.
            void zeileImPdf(p.pfad, p.zeile, true, true).catch(() => {})
          }}>
            <span>{p.nummer && <i className="nummer">{p.nummer}</i>}{p.titel}</span>
          </button>
        ))}
      </div>
    </nav>
  )
}
