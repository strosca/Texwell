// Sichert das Projekt, bevor Claude arbeitet, und zeigt danach, was sich geändert hat.
import { create } from 'zustand'
import { fragen } from '../../gemeinsam/Frage'
import { rust } from '../../gemeinsam/rust'
import { allesSichern, useDokumente } from '../editor/dokumente'
import { dateienZurueck, sichern } from '../historie/historie'
import { holen, setzenBald } from '../privat/privat'
import { useProjekt } from '../projekt/projekt'
import { useClaude } from './chat'
import { kurz, sicherungMelden, type Eintrag } from './verlauf'

type Aenderungen = Extract<Eintrag, { art: 'aenderungen' }>
/** Eine Nachricht samt allem, was Claude daraufhin tut. */
type Zug = { vorher: number; text: string; gemeldet: boolean; /** Hier hat der Nutzer währenddessen selbst geschrieben. */ eigene: Set<string> }

let zug: Zug | null = null
/** Sichern und Abschließen laufen nacheinander, auch wenn der Nutzer sofort weiterschreibt. */
let kette: Promise<void> = Promise.resolve()
const nacheinander = (tun: () => Promise<void>) => (kette = kette.then(tun, tun))

const projektPfad = () => useProjekt.getState().projekt?.pfad
const einfuegen = (ort: number, neu: Eintrag[]) => useClaude.setState((s) => ({ eintraege: s.eintraege.toSpliced(ort, 0, ...neu) }))
const gesichert = (stand: number): Eintrag => ({ art: 'gesichert', stand })

/** Vor jeder Nachricht. Danach darf Claude etwas ändern, auch ohne zu fragen. */
export const vorherSichern = (text: string) => nacheinander(async () => {
  zug = null
  const projekt = projektPfad()
  try {
    const vorher = await sichern({ zwang: true, anlass: `Vor Claude: ${kurz(text)}` })
    if (vorher !== null && projekt === projektPfad()) zug = { vorher, text, gemeldet: false, eigene: new Set() }
  } catch (e) {
    if (projekt === projektPfad()) einfuegen(useClaude.getState().eintraege.length, [{ art: 'hinweis', text: `Der Stand vor der Bearbeitung ließ sich nicht sichern: ${e} Was Claude jetzt ändert, lässt sich nicht zurücksetzen.` }])
  }
})

/** Sobald Claude zum ersten Mal eine Datei ändert, steht davor, dass der Stand gesichert ist. */
export function mitSicherung(alt: Eintrag[], neu: Eintrag[]): Eintrag[] {
  if (!zug || zug.gemeldet) return neu
  const liste = sicherungMelden(alt, neu, zug.vorher)
  zug.gemeldet = liste !== neu
  return liste
}

/** Claude ist fertig: Stand sichern und nennen, was sich seit der Nachricht geändert hat. */
export function abschliessen() {
  const ort = useClaude.getState().eintraege.length
  return nacheinander(async () => {
    const z = zug, projekt = projektPfad()
    if (!projekt) return
    try {
      const abgelehnt = await holen()
      if (abgelehnt.length && projekt === projektPfad()) einfuegen(ort, [{ art: 'hinweis', text: `Nicht übernommen: ${abgelehnt.join(', ')}.` }])
      if (!z) return
      const nachher = await sichern({ zwang: true, anlass: `Claude: ${kurz(z.text)}` })
      if (nachher === null || nachher === z.vorher || zug !== z) return
      setzenBald()
      const dateien = await rust.historieVergleich(projekt, z.vorher, nachher)
      if (zug !== z || !dateien.length) return
      einfuegen(ort, [...(z.gemeldet ? [] : [gesichert(z.vorher)]), { art: 'aenderungen', vorher: z.vorher, nachher, text: z.text, dateien: dateien.map((d) => ({ ...d, auchDu: z.eigene.has(d.pfad), zurueck: false })) }])
      // Claude kann von selbst weiterarbeiten, etwa nach einem Zwischenruf.
      zug = { vorher: nachher, text: z.text, gemeldet: false, eigene: new Set() }
    } catch (e) {
      if (zug === z) einfuegen(ort, [{ art: 'hinweis', text: `Was Claude geändert hat, ließ sich nicht feststellen: ${e}` }])
    }
  })
}
export const vergessen = () => { zug = null }

/** Welche Rücknahme gerade läuft, damit niemand zweimal drückt. */
export const useRuecknahme = create(() => ({ laeuft: false }))

export async function zuruecksetzen(a: Aenderungen, pfade: string[]) {
  const projekt = projektPfad()
  if (!projekt) return
  await allesSichern()
  const seitdem = new Set((await rust.historieVergleich(projekt, a.nachher)).map((d) => d.pfad))
  const weiter = a.dateien.filter((d) => pfade.includes(d.pfad) && (d.auchDu || seitdem.has(d.pfad))).map((d) => `„${d.pfad.split('/').pop()}“`)
  const tun = async () => {
    useRuecknahme.setState({ laeuft: true })
    try {
      await dateienZurueck(a.vorher, pfade, `Zurückgesetzt: ${kurz(a.text)}`, pfade.length === 1 ? `„${pfade[0].split('/').pop()}“ ist wieder wie vor Claude.` : 'Alles ist wieder wie vor Claude.')
      useClaude.setState((s) => ({
        eintraege: s.eintraege.map((e) => (e.art === 'aenderungen' && e.nachher === a.nachher ? { ...e, dateien: e.dateien.map((d) => (pfade.includes(d.pfad) ? { ...d, zurueck: true } : d)) } : e)),
      }))
    } finally {
      useRuecknahme.setState({ laeuft: false })
    }
  }
  if (!weiter.length) return tun()
  fragen({
    titel: 'Auch spätere Änderungen verwerfen?',
    text: `${weiter.join(', ')} ${weiter.length === 1 ? 'wurde' : 'wurden'} auch außerhalb dieser Antwort geändert, zum Beispiel von dir. Das verschwindet mit. In der Historie bleibt es erhalten.`,
    ja: 'Trotzdem zurücksetzen',
    tun,
  })
}

/** Einmal beim Start der App: merkt sich, wo der Nutzer schreibt, während Claude arbeitet. */
export const mitschreiben = () => useDokumente.subscribe((s, vorher) => {
  if (!zug || s.offen === vorher.offen) return
  for (const [pfad, o] of Object.entries(s.offen)) if (o.zustand === 'offen' && vorher.offen[pfad]?.zustand !== 'offen') zug.eigene.add(pfad)
})
