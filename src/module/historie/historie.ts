// Wann Texwell einen Stand anlegt, und das Zurückgehen. Die Stände selbst verwaltet der Windows-Teil.
import { create } from 'zustand'
import { dateiOeffnen, reiterSchliessen, werkzeugOeffnen } from '../../app/anordnung'
import { fragen } from '../../gemeinsam/Frage'
import { melden } from '../../gemeinsam/meldung'
import { rust, type Stand, type Uebersicht } from '../../gemeinsam/rust'
import { allesAbgleichen, allesSichern, dokument, useDokumente } from '../editor/dokumente'
import { baumLaden, useProjekt } from '../projekt/projekt'

const MINUTE = 60_000
/** Ein Stand entsteht nach einer Schreibpause, beim Durchschreiben spätestens nach `LAENGSTENS`. */
const PAUSE = 5 * MINUTE, LAENGSTENS = 20 * MINUTE
const NACH_DEM_OEFFNEN = 1500

export const useHistorie = create<{ uebersicht: Uebersicht | null; fehler: string; /** Im Reiter gewählter Stand. */ gewaehlt: number | null }>(() => ({ uebersicht: null, fehler: '', gewaehlt: null }))
const projektPfad = () => useProjekt.getState().projekt?.pfad

let seit = 0, zuletzt = 0
export function etwasGeaendert() {
  zuletzt = Date.now()
  seit ||= zuletzt
}
/** Ob jetzt ein guter Moment für einen neuen Stand ist. */
export const faellig = (jetzt: number, seit: number, zuletzt: number) => !!seit && (jetzt - zuletzt >= PAUSE || jetzt - seit >= LAENGSTENS)

/** Neu lesen, aber nur, wenn der Reiter offen ist. */
let zuschauer = 0
export const zuschauen = () => { zuschauer++; void laden(); return () => { zuschauer-- } }
let nr = 0
export async function laden() {
  const projekt = projektPfad(), meine = ++nr
  if (!projekt || !zuschauer) return
  try {
    const uebersicht = await rust.historie(projekt)
    if (meine === nr && projektPfad() === projekt) useHistorie.setState({ uebersicht, fehler: '' })
  } catch (e) {
    if (meine === nr) useHistorie.setState({ fehler: String(e) })
  }
}

/** Nennt den Stand, auf dem das Projekt danach aufbaut. */
export async function sichern({ zwang = false, name = null as string | null, anlass = null as string | null } = {}): Promise<number | null> {
  const projekt = projektPfad()
  if (!projekt) return null
  seit = 0
  await allesSichern()
  const id = await rust.historieSichern(projekt, zwang, name, anlass)
  await laden()
  return id
}

/** Öffnet den Reiter mit diesem Stand. */
export function standZeigen(id: number) {
  useHistorie.setState({ gewaehlt: id })
  werkzeugOeffnen('historie')
}

let begonnen = false
/** Einmal beim Start der App. */
export function historieStarten() {
  if (begonnen) return
  begonnen = true
  const leise = () => sichern().catch((e) => useHistorie.setState({ fehler: String(e) }))
  setInterval(() => { if (faellig(Date.now(), seit, zuletzt)) void leise() }, 20_000)
  useProjekt.subscribe((s, vorher) => {
    if (s.projekt === vorher.projekt) return
    seit = 0
    nr++
    useHistorie.setState({ uebersicht: null, fehler: '', gewaehlt: null })
    // Erst wenn das Fenster steht. Beim ersten Mal wird das ganze Projekt gelesen.
    const pfad = s.projekt?.pfad
    if (pfad) setTimeout(() => { if (projektPfad() === pfad) void leise() }, NACH_DEM_OEFFNEN)
  })
  // Auf Netzlaufwerken meldet Windows nichts, deshalb zählt auch das eigene Speichern.
  useDokumente.subscribe((s, vorher) => { if (s.gespeichertUm && s.gespeichertUm !== vorher.gespeichertUm) etwasGeaendert() })
}

const tag = (zeit: number) => new Date(zeit).toDateString()
export function wann(zeit: number, jetzt = Date.now()) {
  const d = new Date(zeit), uhr = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
  if (tag(zeit) === tag(jetzt)) return `heute ${uhr}`
  const gestern = new Date(jetzt)
  gestern.setDate(gestern.getDate() - 1)
  if (tag(zeit) === gestern.toDateString()) return `gestern ${uhr}`
  return `${d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', ...(d.getFullYear() === new Date(jetzt).getFullYear() ? {} : { year: 'numeric' }) })}, ${uhr}`
}
export const heisst = (s: Stand) => (s.name ? `„${s.name}“` : wann(s.zeit))

/** Nach dem Zurückgehen: Reiter gelöschter Dateien schließen, alles andere neu laden. */
async function uebernehmen({ weg, geblieben }: { weg: string[]; geblieben: string[] }, text: string) {
  seit = 0
  for (const pfad of weg) if (!dokument(pfad)?.ungespeichert) reiterSchliessen(pfad, true)
  await Promise.all([baumLaden(), allesAbgleichen(), laden()])
  melden(geblieben.length ? `${text} Nicht angefasst, weil Texwell sie nicht sichern kann: ${geblieben.join(', ')}.` : text)
}

export async function zurueck(s: Stand) {
  await allesSichern()
  await uebernehmen(await rust.historieZurueck(projektPfad()!, s.id), `Zurück auf dem Stand von ${heisst(s)}. Der vorige bleibt in der Historie.`)
}

/** Nur diese Dateien wie in Stand `id`. Der jetzige Stand wird vorher gesichert. */
export async function dateienZurueck(id: number, pfade: string[], anlass: string, text: string) {
  await allesSichern()
  await uebernehmen(await rust.historieDateienZurueck(projektPfad()!, id, pfade, anlass), text)
}

export async function dateiZurueck(s: Stand, pfad: string) {
  await allesSichern()
  const name = pfad.split('/').pop()
  const r = await rust.historieDateienZurueck(projektPfad()!, s.id, [pfad], `${name} von ${heisst(s)}`)
  await uebernehmen(r, r.weg.length ? `„${name}“ gab es damals noch nicht und liegt jetzt im Papierkorb.` : `„${name}“ ist wieder wie ${heisst(s)}.`)
  if (!r.weg.length && !r.geblieben.length) dateiOeffnen(pfad)
}

export const standSichern = () => fragen({ titel: 'Jetzigen Stand benennen', text: 'Benannte Stände bleiben für immer.', eingabe: '', ja: 'Sichern', tun: (name) => sichern({ name }) })
export const benennen = (s: Stand) => fragen({
  titel: 'Stand benennen', text: 'Benannte Stände bleiben für immer.', eingabe: s.name ?? '', ja: 'Benennen',
  tun: async (name) => { await rust.historieBenennen(projektPfad()!, s.id, name); await laden() },
  ...(s.name ? { sonst: { text: 'Name entfernen', tun: async () => { await rust.historieBenennen(projektPfad()!, s.id, null); await laden() } } } : {}),
})
