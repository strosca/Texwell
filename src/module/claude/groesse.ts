// Größe des Claude-Fensters: so tief wie sein Inhalt, bis zu einer Grenze. Breite und Grenze zieht der Nutzer.
import { useLayoutEffect, type RefObject } from 'react'
import { melden } from '../../gemeinsam/meldung'
import { rust } from '../../gemeinsam/rust'
import { useProjekt } from '../projekt/projekt'

export type Fenstergroesse = { breite: number; /** So tief wird der Verlauf höchstens. `null`: nach der Höhe der App. */ tiefe: number | null }
export const SCHMAL = 480
const KLEINSTE_BREITE = 340, KLEINSTE_TIEFE = 160, RAND = 12
const NORMAL: Fenstergroesse = { breite: SCHMAL, tiefe: null }
let uhr: ReturnType<typeof setTimeout> | undefined

export const groesse = () => useProjekt.getState().einstellungen.claudeFenster ?? NORMAL
export const useGroesse = () => useProjekt((s) => s.einstellungen.claudeFenster) ?? NORMAL

export function groesseSetzen(teil: Partial<Fenstergroesse>) {
  const neu = { ...groesse(), ...teil }
  neu.breite = Math.round(Math.max(KLEINSTE_BREITE, Math.min(neu.breite, innerWidth - 2 * RAND)))
  if (neu.tiefe !== null) neu.tiefe = Math.round(Math.max(KLEINSTE_TIEFE, neu.tiefe))
  useProjekt.setState((s) => ({ einstellungen: { ...s.einstellungen, claudeFenster: neu } }))
  clearTimeout(uhr)
  uhr = setTimeout(() => void rust.claudeFensterMerken(neu).catch(melden), 400)
}

/** Wie tief der Verlauf neben Eingabe und Fußzeile höchstens werden kann. */
export function platz(ebene: HTMLElement) {
  const klappe = ebene.querySelector<HTMLElement>('.klappe')!
  return innerHeight - ebene.offsetTop - RAND - (ebene.offsetHeight - klappe.offsetHeight)
}

/** Höhe, auf die der Verlauf gerade zuläuft. Während der Bewegung ist er noch kleiner. */
export const zielhoehe = (innen: Element) => {
  const klappe = innen.closest<HTMLElement>('.klappe')!
  return klappe.style.height ? parseFloat(klappe.style.height) : klappe.clientHeight
}

/** Gibt der Klappe die Höhe ihres Inhalts. Die Bewegung dazwischen macht CSS. */
export function useTiefe(ebene: RefObject<HTMLElement | null>, terminal: boolean, gross: boolean, angedockt: boolean) {
  const { tiefe } = useGroesse()
  useLayoutEffect(() => {
    const e = ebene.current!, klappe = e.querySelector<HTMLElement>('.klappe')!, inhalt = e.querySelector<HTMLElement>('.beitraege')
    // Als Reiter füllt der Verlauf den Slot, darum kümmert sich CSS.
    if (angedockt) {
      klappe.style.height = ''
      e.setAttribute('data-voll', '')
      return
    }
    const anpassen = () => {
      const grenze = Math.max(80, Math.min(tiefe ?? Math.min(innerHeight * 0.74, 780), platz(e)))
      const noetig = terminal ? Infinity : inhalt?.offsetHeight ?? 0
      const hoehe = gross ? Math.round(Math.min(noetig, grenze)) : 0
      if (klappe.style.height !== `${hoehe}px`) klappe.style.height = `${hoehe}px`
      e.toggleAttribute('data-voll', gross && noetig > grenze)
    }
    anpassen()
    const o = new ResizeObserver(anpassen)
    if (inhalt) o.observe(inhalt)
    for (const k of e.children) if (k !== klappe) o.observe(k) // die Eingabe wächst mit dem Text
    addEventListener('resize', anpassen)
    return () => { o.disconnect(); removeEventListener('resize', anpassen) }
  }, [ebene, terminal, gross, tiefe, angedockt])
}
