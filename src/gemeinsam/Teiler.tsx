// Ziehbare Trennwand. Ändert die Größe des Bereichs davor, die Oberfläche richtet sich über eine CSS-Variable danach.
import { useLayoutEffect, useRef, type PointerEvent as Zeiger } from 'react'

const platz = (name: string) => `texwell-teilung-${name}`
const merken = (e: HTMLElement, name: string, groesse: number | null) => {
  if (groesse === null) { e.parentElement!.style.removeProperty(name); localStorage.removeItem(platz(name)) }
  else { e.parentElement!.style.setProperty(name, `${Math.round(groesse)}px`); localStorage.setItem(platz(name), String(Math.round(groesse))) }
}

/** `quer`: Variable für die Höhe, wenn die Bereiche übereinander liegen. Doppelklick stellt zurück. */
export function Teiler({ spalte, quer, was }: { spalte?: string; quer: string; was: string }) {
  const ort = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    for (const name of [spalte, quer]) {
      const wert = name && Number(localStorage.getItem(platz(name)))
      if (name && wert) ort.current!.parentElement!.style.setProperty(name, `${wert}px`)
    }
  }, [spalte, quer])
  const lage = (e: HTMLElement) => {
    const davor = e.previousElementSibling!.getBoundingClientRect(), senkrecht = !!spalte && e.offsetHeight > e.offsetWidth
    return { senkrecht, name: senkrecht ? spalte! : quer, groesse: senkrecht ? davor.width : davor.height }
  }
  const ziehen = (p: Zeiger<HTMLDivElement>) => {
    if (p.button !== 0) return
    p.preventDefault()
    const e = p.currentTarget, { senkrecht, name, groesse } = lage(e), ab = senkrecht ? p.clientX : p.clientY
    e.setPointerCapture(p.pointerId)
    const los = (q: PointerEvent) => merken(e, name, Math.max(60, groesse + (senkrecht ? q.clientX : q.clientY) - ab))
    e.addEventListener('pointermove', los)
    e.addEventListener('lostpointercapture', () => {
      e.removeEventListener('pointermove', los)
      // Über die Grenze gezogen: Was zu sehen ist, gilt.
      merken(e, name, lage(e).groesse)
    }, { once: true })
  }
  return (
    <div ref={ort} className={`teiler ${spalte ? '' : 'quer'}`} role="separator" tabIndex={0} aria-label={was} title="Ziehen ändert die Größe, Doppelklick stellt zurück" onPointerDown={ziehen}
      onDoubleClick={(k) => merken(k.currentTarget, lage(k.currentTarget).name, null)}
      onKeyDown={(k) => {
        const { senkrecht, name, groesse } = lage(k.currentTarget)
        const um = (senkrecht ? { ArrowLeft: -20, ArrowRight: 20 } : { ArrowUp: -20, ArrowDown: 20 } as Record<string, number>)[k.key as 'ArrowLeft']
        if (!um) return
        k.preventDefault()
        merken(k.currentTarget, name, Math.max(60, groesse + um))
      }} />
  )
}
