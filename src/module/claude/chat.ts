// Die Sitzung mit Claude. Sie lebt außerhalb von React: Ausblenden oder Umbauen der Oberfläche beendet sie nicht.
import { create } from 'zustand'
import { melden } from '../../gemeinsam/meldung'
import { rust } from '../../gemeinsam/rust'
import { claudeSlot, claudeSlotWeg, claudeVorn, useClaudeSlot } from '../../app/anordnung'
import { groesse } from './groesse'
import { allesSichern } from '../editor/dokumente'
import { projekteinstellungen, projekteinstellungenMerken, useProjekt } from '../projekt/projekt'
import { durchsehen, holen, stellen, vorherPruefen } from '../privat/privat'
import { AENDERT, VERBRAUCH, LEER, ablehnen, erlauben, lesen, unbekannteFrage, type Anfrage, type Verlauf } from './verlauf'
import type { Anhang } from './anhang'
import { abschliessen, mitschreiben, mitSicherung, vergessen, vorherSichern } from './sicherung'

type Zustand = Verlauf & {
  /** Sichtbar über der App. */
  offen: boolean
  bereit: boolean
  /** Es gibt etwas, das der Nutzer noch nicht gesehen hat. */
  neues: boolean
  /** Gewähltes Modell. Leer heißt: wie in Claude Code eingestellt. */
  wunschmodell: string
}
const FRISCH = { ...LEER, bereit: false, neues: false }
export const useClaude = create<Zustand>(() => ({ ...FRISCH, offen: false, wunschmodell: '' }))
const { getState: jetzt, setState: setzen } = useClaude

const FEHLT = 'Claude Code wurde nicht gefunden. Installiere es in PowerShell mit „irm https://claude.ai/install.ps1 | iex“ und versuche es dann noch einmal.'
let nummer = 0
let startet: Promise<void> | null = null
let laeuft = false
let stapel: Record<string, unknown>[] = []
let takt: ReturnType<typeof setTimeout> | undefined

const hinweis = (text: string) => setzen((s) => ({ eintraege: [...s.eintraege, { art: 'hinweis', text }] }))
const senden = (zeile: object) => rust.claudeChatSenden(JSON.stringify(zeile))
const steuern = (request: object) => laeuft ? senden({ type: 'control_request', request_id: crypto.randomUUID(), request }).catch((e) => hinweis(String(e))) : undefined

let gefragtUm = 0
/** Fragt Claude Code, wie viel vom Abo verbraucht ist. Das kostet nichts und schickt keine Nachricht. */
function verbrauchFragen() {
  if (!laeuft) return
  gefragtUm = Date.now()
  void senden({ type: 'control_request', request_id: VERBRAUCH, request: { subtype: 'get_usage', skip_behaviors: true } }).catch(() => {})
}

/** Viele kleine Textstücke kommen gebündelt an, sonst zeichnet sich der Chat ständig neu. */
function verarbeiten() {
  takt = undefined
  const zeilen = stapel
  stapel = []
  const vorher = jetzt().laeuft
  setzen((s) => {
    const v = zeilen.reduce<Verlauf>(lesen, s)
    const neues = !s.offen && (v.anfragen.length > s.anfragen.length || (s.laeuft && !v.laeuft))
    return { ...v, eintraege: mitSicherung(s.eintraege, v.eintraege), neues: s.neues || neues }
  })
  const fertig = new Set(zeilen.flatMap((z) => { const c = z.type === 'user' && (z.message as { content?: unknown })?.content; return Array.isArray(c) ? c.map((b) => b.tool_use_id as string) : [] }))
  // Gleich übertragen, damit Text und PDF mitwachsen. Nach der letzten Änderung erledigt das `abschliessen`.
  if (jetzt().laeuft && jetzt().eintraege.some((e) => e.art === 'werkzeug' && fertig.has(e.id) && AENDERT.includes(e.name))) void holen().catch(melden)
  if (vorher && !jetzt().laeuft) {
    void abschliessen()
    verbrauchFragen()
  }
}

function beendet(fehler: string, fortgesetzt: boolean) {
  laeuft = false
  startet = null
  const mitten = jetzt().laeuft
  setzen((s) => ({ bereit: false, laeuft: false, anfragen: [], eintraege: s.eintraege.map((e) => (e.art === 'text' && e.offen ? { ...e, offen: false } : e)) }))
  // Eine alte Unterhaltung, die Claude nicht mehr findet, soll den nächsten Versuch nicht wieder verhindern.
  if (fortgesetzt && /No conversation found/i.test(fehler)) setzen({ sitzung: null })
  if (mitten) void abschliessen()
  if (mitten || fehler) hinweis(`Claude hat sich beendet.${fehler ? ` ${fehler}` : ''} Schreib einfach weiter, dann startet es neu.`)
}

function starten(): Promise<void> {
  if (laeuft) return Promise.resolve()
  if (startet) return startet
  const projekt = useProjekt.getState().projekt?.pfad
  if (!projekt) return Promise.reject('Es ist kein Projekt geöffnet.')
  if (!darf()) return Promise.reject('Claude hat keinen Zugriff auf dieses Projekt.')
  const nr = ++nummer
  const { sitzung } = jetzt()
  const meins = (startet = rust
    .claudeChatStarten(projekt, sitzung, (zeile) => {
      if (nr !== nummer) return
      let z: Record<string, unknown>
      try { z = JSON.parse(zeile) } catch { return }
      if (z.type === 'texwell_ende') {
        clearTimeout(takt)
        verarbeiten()
        return beendet(String(z.fehler ?? ''), !!sitzung)
      }
      if (unbekannteFrage(z)) void senden({ type: 'control_response', response: { subtype: 'error', request_id: z.request_id, error: 'Texwell kennt diese Frage nicht.' } })
      stapel.push(z)
      takt ??= setTimeout(verarbeiten, 40)
    })
    .then(async () => {
      if (nr !== nummer) return
      laeuft = true
      await senden({ type: 'control_request', request_id: 'init', request: { subtype: 'initialize' } })
      const { wunschmodell } = jetzt()
      if (wunschmodell) await steuern({ subtype: 'set_model', model: wunschmodell })
      setzen({ bereit: true })
      verbrauchFragen()
    })
    .catch((e) => { throw /nicht starten/.test(String(e)) ? FEHLT : e })
    .finally(() => { if (startet === meins) startet = null }))
  return meins
}

function anhalten() {
  nummer++
  laeuft = false
  startet = null
  clearTimeout(takt)
  takt = undefined
  stapel = []
  return rust.claudeChatBeenden()
}

const darf = () => projekteinstellungen().claudeKopie && !projekteinstellungen().shellEscape

/** Jeder Weg zu Claude führt hier durch. Ohne Durchsicht und Zustimmung für dieses Projekt läuft nichts. */
export function erlaubt(dann: () => void) {
  const { projekt } = useProjekt.getState()
  if (!projekt) return
  if (darf()) return dann()
  if (projekteinstellungen().shellEscape) return melden('Claude ist gesperrt, solange dieses Projekt Programme starten darf. Über sie käme Claude an andere Dateien. Das lässt sich in den Einstellungen abschalten.')
  void durchsehen('zugriff', async () => {
    if (useProjekt.getState().projekt !== projekt) return
    try {
      await projekteinstellungenMerken({ claudeKopie: true })
    } catch (e) {
      await projekteinstellungenMerken({ claudeKopie: false }).catch(() => {})
      throw e
    }
    // Erst wenn der Dialog zu ist, sonst bekommt das Eingabefeld die Tastatur nicht.
    setTimeout(() => {
      if (useProjekt.getState().projekt !== projekt) return
      void starten().catch(() => {})
      dann()
    })
  }).catch(melden)
}

/** Nimmt die Zustimmung für dieses Projekt zurück, beendet Claude und löscht die Kopie. */
export async function verbieten() {
  const projekt = useProjekt.getState().projekt?.pfad
  try {
    // Erst merken: Ein Start, der gerade beginnt, wird dann abgelehnt oder gleich mit beendet.
    await projekteinstellungenMerken({ claudeKopie: false })
  } finally {
    await beenden()
  }
  if (projekt) await rust.privatLoeschen(projekt)
}

/** Hält Claude an und blendet es aus. Was es schon geändert hat, kommt noch ins Projekt. */
export async function beenden() {
  const mitten = jetzt().laeuft
  setzen({ laeuft: false, bereit: false, anfragen: [], offen: false })
  // Ein leerer Chat neben dem Text sähe aus, als dürfte Claude noch.
  if (angedockt()) claudeSlotWeg()
  await anhalten()
  if (mitten) await abschliessen()
}

/** Schickt eine Frage ab. `false`: noch nicht, erst muss der Nutzer zustimmen. */
export function abschicken(text: string, anhaenge: Anhang[], danach: () => void) {
  if (/^\/(clear|new|reset)\s*$/.test(text)) return neueUnterhaltung(), danach()
  if (/^\/login\b/.test(text)) return anmelden(), danach()
  erlaubt(() => void allesSichern().then(() => vorherPruefen(() => {
    danach()
    // Ein Zwischenruf gehört noch zur Antwort, die gerade läuft.
    const dazwischen = jetzt().laeuft
    setzen((s) => ({
      laeuft: true,
      eintraege: [...s.eintraege, { art: 'nutzer', text, anlagen: anhaenge.map(({ name, bild }) => ({ name, bild })) }],
    }))
    void (async () => {
      const projekt = useProjekt.getState().projekt?.pfad
      try {
        // Die Kopie entsteht aus dem, was auf der Platte steht.
        await allesSichern()
        if (!dazwischen) await vorherSichern(text || anhaenge.map((a) => a.name).join(', '))
        if (projekt !== useProjekt.getState().projekt?.pfad) return
        // Mitten in einer Antwort bleibt die Kopie, wie Claude sie kennt.
        if (!dazwischen) await stellen()
        if (projekt !== useProjekt.getState().projekt?.pfad) return
        await starten()
        if (projekt !== useProjekt.getState().projekt?.pfad) return
        await senden({ type: 'user', message: { role: 'user', content: [...anhaenge.map((a) => a.block), ...(text ? [{ type: 'text', text }] : [])] }, parent_tool_use_id: null })
      } catch (e) {
        if (projekt !== useProjekt.getState().projekt?.pfad) return
        setzen({ laeuft: false })
        hinweis(String(e))
      }
    })()
  })).catch(melden))
}

export const unterbrechen = () => void steuern({ subtype: 'interrupt' })
export const modusWaehlen = (mode: string) =>
  erlaubt(() => void starten().then(() => steuern({ subtype: 'set_permission_mode', mode })).catch((e) => hinweis(String(e))))
export function modellWaehlen(model: string) {
  setzen({ wunschmodell: model })
  void steuern({ subtype: 'set_model', model: model || 'default' })
}

function antworten(a: Anfrage, response: object) {
  setzen((s) => ({ anfragen: s.anfragen.filter((x) => x.id !== a.id) }))
  void senden({ type: 'control_response', response: { subtype: 'success', request_id: a.id, response } }).catch((e) => hinweis(String(e)))
}
export const zustimmen = (a: Anfrage, immer = false) => antworten(a, erlauben(a, a.eingabe, immer))
export const verweigern = (a: Anfrage) => antworten(a, ablehnen())
export const beantworten = (a: Anfrage, answers: Record<string, string>) => antworten(a, erlauben(a, { ...a.eingabe, answers }))

export function neueUnterhaltung() {
  vergessen()
  void anhalten().finally(() => { if (darf()) void starten().catch(() => {}) })
  setzen(({ befehle, modelle, verbrauch }) => ({ ...FRISCH, befehle, modelle, verbrauch }))
}

/** Anmelden geht nur in Claude Code selbst, in einem eigenen Fenster. */
export function anmelden() {
  hinweis('Die Anmeldung ist in einem eigenen Fenster offen. Danach geht es hier weiter.')
  void rust.claudeAnmelden().then(async () => {
    await anhalten()
    setzen({ bereit: false, laeuft: false, anfragen: [] })
    if (darf()) await starten()
  }).catch((e) => hinweis(String(e)))
}

const fokus = () => requestAnimationFrame(() => document.querySelector<HTMLElement>('.claude-ebene .eingabe textarea')?.focus())
const angedockt = () => useClaudeSlot.getState().da

/** Als Reiter kommt Claude nur nach vorn. Ausblenden würde ein Loch in die Anordnung reißen. */
export function zeigen(offen = !jetzt().offen || angedockt()) {
  if (!offen) {
    if (!angedockt()) setzen({ offen })
    return
  }
  erlaubt(() => {
    if (angedockt()) {
      claudeVorn()
      fokus()
    }
    setzen({ offen, neues: false })
    // Inzwischen kann ein Fenster abgelaufen oder anderswo etwas verbraucht sein.
    verbrauchAuffrischen()
  })
}
export const verbrauchAuffrischen = () => { if (Date.now() - gefragtUm > 60_000) verbrauchFragen() }

export function andocken() { claudeSlot(groesse().breite); fokus() }
export function loesen() { claudeSlotWeg(); zeigen(true) }

let begonnen = false
/** Einmal beim Start der App. Hat das Projekt die Zustimmung, startet Claude mit ihm und wartet im Hintergrund. */
export function claudeStarten() {
  if (begonnen) return
  begonnen = true
  mitschreiben()
  useClaudeSlot.subscribe((s, vorher) => {
    // Als Reiter gilt Claude als offen, solange er vorn liegt. Geschlossen wird daraus wieder die ausgeblendete Ebene.
    if (s.vorn !== vorher.vorn || s.da !== vorher.da) setzen(s.vorn ? { offen: true, neues: false } : { offen: false })
  })
  useProjekt.subscribe((s, vorher) => {
    if (s.projekt === vorher.projekt) return
    vergessen()
    if (vorher.projekt) {
      void anhalten()
    }
    setzen({ ...FRISCH, offen: false })
    // Erst das Projekt zeigen, dann Claude laden.
    if (s.projekt && darf()) setTimeout(() => useProjekt.getState().projekt === s.projekt && darf() && !laeuft && void starten().catch(() => {}), 1200)
  })
}
