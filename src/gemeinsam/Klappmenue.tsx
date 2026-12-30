// Knopf, der ein kleines Menü öffnet. Es liegt direkt im Fenster, sonst würde es im Reiter abgeschnitten.
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Symbol } from './Symbol'

export type Eintrag = { name: string; tun: () => void; hinweis?: string; /** Teil einer Auswahl: bekommt einen Haken, wenn es gilt. */ gewaehlt?: boolean; /** Linie darüber. */ trennen?: boolean }

export function Klappmenue({ eintraege, nachOben, children, ...knopf }: { eintraege: Eintrag[]; /** Öffnet nach oben, linksbündig. */ nachOben?: boolean; children: ReactNode; className?: string; title?: string; 'aria-label'?: string }) {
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
        {...knopf} aria-haspopup="menu" aria-expanded={!!ort}
        onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setOrt(ort ? null : nachOben ? { left: r.left, ...(r.top > innerHeight / 2 ? { bottom: innerHeight - r.top + 4 } : { top: r.bottom + 4 }) } : { right: Math.max(8, innerWidth - r.right), top: r.bottom + 4 }) }}
      >{children}</button>
      {ort && createPortal(
        <div className="menue" role="menu" style={ort}>
          {eintraege.map((e) => <Fragment key={e.name}>{e.trennen && <hr />}<button role={e.gewaehlt === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={e.gewaehlt} title={e.hinweis} onClick={e.tun}>{e.name}{e.gewaehlt && <Symbol name="haken" groesse={13} />}</button></Fragment>)}
        </div>,
        document.body,
      )}
    </>
  )
}
