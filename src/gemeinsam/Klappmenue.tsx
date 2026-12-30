// Knopf, der ein kleines Menü öffnet. Es liegt direkt im Fenster, sonst würde es im Reiter abgeschnitten.
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Symbol } from './Symbol'

export type Eintrag = { name: string; tun: () => void; hinweis?: string; /** Teil einer Auswahl: bekommt einen Haken, wenn es gilt. */ gewaehlt?: boolean }

type Lage = 'unten rechts' | 'oben links' | 'oben rechts'
/** Bündig mit dem Knopf. „oben“ öffnet nach unten, wenn darüber kein Platz ist. */
const ortBei = (r: DOMRect, lage: Lage): React.CSSProperties => ({
  ...(lage === 'oben links' ? { left: r.left } : { right: Math.max(8, innerWidth - r.right) }),
  ...(lage !== 'unten rechts' && r.top > innerHeight / 2 ? { bottom: innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
})

export function Klappmenue({ eintraege = [], inhalt, lage = 'unten rechts', beimOeffnen, children, ...knopf }: { eintraege?: Eintrag[]; /** Statt eines Menüs etwas zum Ansehen. */ inhalt?: ReactNode; lage?: Lage; beimOeffnen?: () => void; children: ReactNode; className?: string; title?: string; 'aria-label'?: string }) {
  const [ort, setOrt] = useState<React.CSSProperties | null>(null)
  useEffect(() => {
    if (!ort) return
    const weg = () => setOrt(null)
    const taste = (e: KeyboardEvent) => e.key === 'Escape' && weg()
    addEventListener('click', weg)
    addEventListener('blur', weg)
    addEventListener('keydown', taste)
    return () => {
      removeEventListener('click', weg)
      removeEventListener('blur', weg)
      removeEventListener('keydown', taste)
    }
  }, [ort])
  return (
    <>
      <button
        {...knopf} aria-haspopup={inhalt ? 'dialog' : 'menu'} aria-expanded={!!ort}
        onClick={(e) => { e.stopPropagation(); if (!ort) beimOeffnen?.(); setOrt(ort ? null : ortBei(e.currentTarget.getBoundingClientRect(), lage)) }}
      >{children}</button>
      {ort && createPortal(
        <div className="menue" role={inhalt ? 'dialog' : 'menu'} style={ort}>
          {inhalt}
          {eintraege.map((e) => <button key={e.name} role={e.gewaehlt === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={e.gewaehlt} title={e.hinweis} onClick={e.tun}>{e.name}{e.gewaehlt && <Symbol name="haken" groesse={13} />}</button>)}
        </div>,
        document.body,
      )}
    </>
  )
}
