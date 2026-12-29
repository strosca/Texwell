// Git für das offene Projekt: was sich geändert hat, Commit, Push und Pull. Nichts davon passiert von selbst.
import { create } from 'zustand'
import { fragen } from '../../gemeinsam/Frage'
import { melden } from '../../gemeinsam/meldung'
import { rust, type GitUebersicht } from '../../gemeinsam/rust'
import { allesAbgleichen, allesSichern, useDokumente } from '../editor/dokumente'
import { sichern } from '../historie/historie'
import { pdfAktuell, useKompilieren } from '../kompilieren/kompilieren'
import { baumLaden, useProjekt } from '../projekt/projekt'

type Zustand = {
  u: GitUebersicht | null
  fehler: string
  /** Was gerade läuft, in Worten. */
  laeuft: string
  /** Dateien, die nicht mit in den Commit sollen. */
  ab: string[]
  mitPdf: boolean
  nachricht: string
  /** Datei, deren Änderung rechts steht. Leer: der Graph der Commits. */
  gewaehlt: string
}
const LEER: Zustand = { u: null, fehler: '', laeuft: '', ab: [], mitPdf: true, nachricht: '', gewaehlt: '' }
export const useGit = create<Zustand>(() => LEER)
const { getState: jetzt, setState: setzen } = useGit
const projektPfad = () => useProjekt.getState().projekt?.pfad
const haupt = () => useKompilieren.getState().haupt

let nr = 0
export async function laden() {
  const projekt = projektPfad(), meine = ++nr
  if (!projekt) return
  try {
    const u = await rust.gitLesen(projekt, haupt())
    if (meine === nr && projektPfad() === projekt) setzen({ u, fehler: '' })
  } catch (e) {
    if (meine === nr) setzen({ fehler: String(e) })
  }
}

/** Immer nur ein Vorgang. Danach steht die Übersicht wieder richtig da. */
async function arbeiten(was: string, tun: (projekt: string) => Promise<unknown>) {
  const projekt = projektPfad()
  if (!projekt || jetzt().laeuft) return
  setzen({ laeuft: was })
  try {
    await tun(projekt)
  } finally {
    if (projektPfad() === projekt) {
      setzen({ laeuft: '' })
      await laden()
    }
  }
}
const leise = (lauf: Promise<unknown>) => void lauf.catch(melden)

/** Nach allem, was Dateien im Projekt ändert. */
const dateienNeu = () => Promise.all([baumLaden(), allesAbgleichen()])

export const einrichten = () => leise(arbeiten('Git wird eingerichtet', (p) => rust.gitEinrichten(p, haupt())))

export const verbinden = (adresse: string) => arbeiten('Wird verbunden', (p) => rust.gitVerbinden(p, adresse))
export const adresseAendern = () => fragen({ titel: 'Adresse auf GitHub', text: 'Zum Beispiel https://github.com/name/arbeit', eingabe: jetzt().u?.adresse ?? '', ja: 'Ändern', tun: verbinden })
export const imBrowser = (neu: boolean) => { const p = projektPfad(); if (p) leise(rust.gitImBrowser(p, neu)) }

/** Git schreibt in jeden Commit, von wem er ist. */
function personFragen(dann: () => void) {
  fragen({
    titel: 'Wie heißt du?', text: 'Git schreibt deinen Namen in jeden Commit.', eingabe: '', ja: 'Weiter',
    tun: async (name) => {
      // Erst wenn dieser Dialog zu ist, kann der nächste kommen.
      setTimeout(() => fragen({
        titel: 'Und deine E-Mail-Adresse?', text: 'Am besten die von GitHub. In einem öffentlichen Repository kann sie jeder sehen.', eingabe: '', ja: 'Fertig',
        tun: async (mail) => { await rust.gitPerson(projektPfad()!, name, mail); dann() },
      }))
    },
  })
}

export function commit(pdfErsetzen = false) {
  const { u, nachricht, ab, mitPdf } = jetzt()
  if (!u || !nachricht.trim()) return
  if (!u.person) return personFragen(() => { void laden().then(() => commit(pdfErsetzen)) })
  // Es zählt, was der Nutzer gesehen hat. Was währenddessen dazukommt, bleibt für den nächsten.
  const pfade = u.aenderungen.filter((a) => u.zusammenfuehren || !ab.includes(a.pfad)).map((a) => a.pfad)
  leise(arbeiten('Commit läuft', async (projekt) => {
    await allesSichern()
    let zusatz = ''
    if (mitPdf && haupt()) {
      setzen({ laeuft: 'Das PDF wird noch fertig' })
      if (!(await pdfAktuell())) zusatz = ' Das PDF darin ist vom letzten Lauf ohne Fehler.'
      if (projektPfad() !== projekt) return
      setzen({ laeuft: 'Commit läuft' })
    }
    const pdf = mitPdf ? (await rust.gitLesen(projekt, haupt())).pdf : null
    if (pdf?.fremd && !pdfErsetzen) {
      return fragen({
        titel: `„${pdf.pfad}“ ersetzen?`, text: 'Dort liegt schon eine Datei, die nicht aus einem Commit stammt. Texwell legt beim Commit das aktuelle PDF an diese Stelle. Die alte Fassung bleibt in der Historie.', ja: 'Ersetzen',
        tun: async () => { await sichern({ zwang: true, anlass: 'Vor dem Commit' }); setTimeout(() => commit(true)) },
      })
    }
    await rust.gitCommit(projekt, nachricht, pfade, pdf ? haupt() : null, pdfErsetzen)
    setzen({ nachricht: '', ab: [], gewaehlt: '' })
    melden((u.adresse ? 'Commit fertig. Mit „Push“ kommt er auf GitHub.' : 'Commit fertig.') + zusatz)
  }))
}

export const push = () => leise(arbeiten('Wird hochgeladen', async (p) => { await rust.gitPush(p); melden('Alles ist auf GitHub.') }))

export const pull = () => leise(arbeiten('Wird geholt', async (projekt) => {
  // Lässt sich der Stand nicht sichern, bleibt alles, wie es ist.
  await sichern({ zwang: true, anlass: 'Vor dem Pull' })
  const wie = await rust.gitPull(projekt)
  await dateienNeu()
  if (wie === 'konflikt') setzen({ nachricht: 'Mit GitHub zusammengeführt', gewaehlt: '' })
  melden({ gleich: 'Auf GitHub gibt es nichts Neues.', neu: 'Das Neue von GitHub ist da.', konflikt: 'Einige Stellen sind hier und auf GitHub verschieden. Wähle, was gelten soll.' }[wie])
}))

export const zuruecknehmen = () => fragen({
  titel: 'Pull zurücknehmen?', text: 'Das Projekt ist danach wieder wie vor dem Pull. Auf GitHub ändert sich nichts.', ja: 'Zurücknehmen',
  tun: () => arbeiten('Wird zurückgenommen', async (p) => {
    await sichern({ zwang: true, anlass: 'Pull zurückgenommen' })
    await rust.gitZuruecknehmen(p)
    setzen({ nachricht: '' })
    await dateienNeu()
  }),
})

export const loesen = (pfad: string, wahl: 'text' | 'meine' | 'andere') => arbeiten('Wird übernommen', async (p) => {
  await rust.gitLoesen(p, pfad, wahl)
  // Weiter mit der nächsten Datei, Konflikte stehen oben.
  setzen({ gewaehlt: '' })
  await dateienNeu()
})

let begonnen = false, uhr: ReturnType<typeof setTimeout> | undefined
/** Beim Tippen nicht nach jedem Speichern nachsehen. */
const bald = () => { clearTimeout(uhr); uhr = setTimeout(() => { if (!jetzt().laeuft) void laden() }, 1200) }

/** Einmal beim Start der App. */
export function gitStarten() {
  if (begonnen) return
  begonnen = true
  useProjekt.subscribe((s, vorher) => {
    if (s.projekt !== vorher.projekt) { nr++; setzen(LEER, true) }
    if (s.projekt && (s.projekt !== vorher.projekt || s.baum !== vorher.baum)) bald()
  })
  useDokumente.subscribe((s, vorher) => { if (s.gespeichertUm && s.gespeichertUm !== vorher.gespeichertUm) bald() })
  useKompilieren.subscribe((s, vorher) => { if (s.haupt !== vorher.haupt || s.pdfNr !== vorher.pdfNr) bald() })
}

export const anzahl = (u: GitUebersicht | null) => u?.aenderungen.length ?? 0
