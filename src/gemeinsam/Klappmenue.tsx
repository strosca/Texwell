// Knopf, der ein kleines Menü öffnet. Es liegt direkt im Fenster, sonst würde es im Reiter abgeschnitten.
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export type Eintrag = { name: string; tun: () => void; hinweis?: string }

export function Klappmenue({ eintraege, children, ...knopf }: { eintraege: Eintrag[]; children: ReactNode; className?: string; title?: string; 'aria-label'?: string }) {
  const [ort, setOrt] = useState<{ rechts: number; oben: number } | null>(null)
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
        onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setOrt(ort ? null : { rechts: Math.max(8, innerWidth - r.right), oben: r.bottom + 4 }) }}
      >{children}</button>
      {ort && createPortal(
        <div className="menue" role="menu" style={{ right: ort.rechts, top: ort.oben }}>
          {eintraege.map((e) => <button key={e.name} role="menuitem" title={e.hinweis} onClick={e.tun}>{e.name}</button>)}
        </div>,
        document.body,
      )}
    </>
  )
}
