// Geöffnete Dateien: laden, automatisch speichern, Änderungen von außen abgleichen.
// Ein Dokument lebt unabhängig von React, damit beim Verschieben von Reitern nichts verloren geht.
import { isolateHistory, redo, undo } from '@codemirror/commands'
import { Transaction, type ChangeSpec } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { create } from 'zustand'
import { rust, type Autosave, type Format, type Gespeichert, type Text } from '../../gemeinsam/rust'
import { editorZustand } from './codemirror'

/** Vorgabe und jetziger Wert, den projekt.ts aus den Einstellungen setzt. */
export const AUTOSAVE: Autosave = { art: 'pause', sekunden: 5 }
let autosave = AUTOSAVE
export const autosaveSetzen = (a?: Autosave | null) => { autosave = a ?? AUTOSAVE }
/** So schnell liegt Ungespeichertes außerhalb des Projekts bereit, falls Texwell abstürzt. */
const PAUSE_BIS_ENTWURF = 1000
const PAUSE_NACH_FEHLER = 5000

export type Zustand = 'sauber' | 'offen' | 'konflikt' | 'geloescht' | 'fehler'
type Schnappschuss = { zustand: Zustand; fehler: string; entwurf: boolean; manuell: boolean }
/** Woher der Text kommt und wohin er geht. Üblich ist die Datei selbst, ein PDF wird dafür umgewandelt. */
export type Ablage = {
  /** Unterscheidet verschiedene Texte zu derselben Datei, etwa die Seiten eines PDFs. */
  kennung: string
  /** Ungespeichertes lohnt keinen Entwurf. */
  ohneEntwurf?: boolean
  lesen(projekt: string, pfad: string): Promise<Text>
  /** `quelle` ist die geöffnete Datei, `pfad` das Ziel. Bei einer Kopie ist das nicht dasselbe. */
  schreiben(projekt: string, pfad: string, text: string, format: Format, erwartet: string | null, quelle: string): Promise<Gespeichert>
}
const DATEI: Ablage = { kennung: '', lesen: (p, d) => rust.lesen(p, d), schreiben: (p, d, t, f, e) => rust.schreiben(p, d, t, f, e) }

/** Was die Oberfläche über jedes offene Dokument wissen muss, nach Pfad. */
export const useDokumente = create<{ offen: Record<string, Schnappschuss>; aktiv: string; gespeichertUm: Date | null }>(() => ({
  offen: {},
  aktiv: '',
  gespeichertUm: null,
}))

/** Wo der Cursor im zuletzt benutzten Editor steht. */
export const useCursor = create(() => ({ pfad: '', zeile: 0, spalte: 0, markiert: 0 }))

/** Tastenkürzel des Editors, die andere Module ausführen. Belegt in App.tsx. */
export const tasten = { kompilieren: () => {}, gespeichert: () => {}, imPdf: (_leise?: boolean) => {} }

const alle = new Map<string, Dokument>()
export const dokument = (pfad: string) => alle.get(pfad)
export const dokumente = () => [...alle.values()]

/** Kleinste Änderung zwischen zwei Texten, damit Cursor und Scrollposition bleiben. */
export function unterschied(alt: string, neu: string): ChangeSpec | null {
  if (alt === neu) return null
  let von = 0
  const kurz = Math.min(alt.length, neu.length)
  while (von < kurz && alt[von] === neu[von]) von++
  let hinten = 0
  while (hinten < kurz - von && alt[alt.length - 1 - hinten] === neu[neu.length - 1 - hinten]) hinten++
  return { from: von, to: alt.length - hinten, insert: neu.slice(von, neu.length - hinten) }
}

export class Dokument {
  readonly view: EditorView
  private version = 0
  private gesichert = 0
  private zustand: Zustand = 'sauber'
  private fehler = ''
  private entwurf: string | null = null
  private uhr: ReturnType<typeof setTimeout> | undefined
  /** Die Uhr steht auf dem nächsten festen Takt. Tippen stellt sie nicht zurück. */
  private imTakt = false
  private entwurfUhr: ReturnType<typeof setTimeout> | undefined
  private entwurfFertig: Promise<unknown> = Promise.resolve()
  private laeuft: Promise<void> | null = null
  private zu = false
  /** Andere Ansichten derselben Datei, etwa die Zeichenfläche. */
  readonly beobachter = new Set<() => void>()
  /** Zeichnungen speichert nur der Nutzer. Bis dahin liegt der Stand als Entwurf bereit. */
  private manuell = false

  private constructor(readonly projekt: string, public pfad: string, text: string, private stand: string, private format: Format, private ablage: Ablage, private gespeichert = text) {
    this.view = new EditorView({
      state: editorZustand(text, () => this.pfad, {
        geaendert: () => this.geaendert(),
        speichern: () => void this.speichern().then(() => tasten.gespeichert()),
        kompilieren: () => tasten.kompilieren(),
        imPdf: (leise) => tasten.imPdf(leise),
        cursor: (zeile, spalte, markiert) => useCursor.setState({ pfad: this.pfad, zeile, spalte, markiert }),
        text: () => this.beobachter.forEach((b) => b()),
      }),
    })
  }

  static async oeffnen(projekt: string, pfad: string, ablage: Ablage = DATEI): Promise<Dokument> {
    const da = alle.get(pfad)
    if (da?.ablage.kennung === ablage.kennung) return da
    await da?.schliessen()
    const [t, entwurf] = await Promise.all([ablage.lesen(projekt, pfad), ablage.ohneEntwurf ? null : rust.entwurfLesen(projekt, pfad + ablage.kennung)])
    const zwischenzeitlich = alle.get(pfad)
    if (zwischenzeitlich) return zwischenzeitlich.ablage.kennung === ablage.kennung ? zwischenzeitlich : Dokument.oeffnen(projekt, pfad, ablage)
    const d = new Dokument(projekt, pfad, t.text, t.stand, t.format, ablage)
    if (entwurf !== null && entwurf !== t.text) d.entwurf = entwurf
    else if (entwurf !== null) d.entwurfWeg()
    alle.set(pfad, d)
    d.zeigen()
    return d
  }

  get text() {
    return this.view.state.doc.toString()
  }

  /** Ersetzt den Text von einer anderen Ansicht aus, als ein eigener Schritt für „Rückgängig“. */
  ersetzen(text: string) {
    const changes = unterschied(this.text, text)
    if (changes) this.view.dispatch({ changes, annotations: isolateHistory.of('full') })
  }
  rueckgaengig = () => undo(this.view)
  wiederholen = () => redo(this.view)

  private zeigen(zustand = this.zustand, fehler = '') {
    this.zustand = zustand
    this.fehler = fehler
    if (this.zu) return
    useDokumente.setState((s) => ({
      offen: { ...s.offen, [this.pfad]: { zustand, fehler: this.fehler, entwurf: this.entwurf !== null, manuell: this.manuell } },
    }))
  }

  /** Solange eine Zeichenfläche offen ist, speichert nur der Nutzer. Ungespeichertes bleibt es auch danach. */
  vonHand(an: boolean) {
    this.manuell = an || (this.manuell && this.ungespeichert)
    this.zeigen()
  }
  get ungespeichert() {
    return this.version !== this.gesichert
  }

  private geaendert() {
    this.version++
    if (this.manuell && this.zustand === 'offen' && this.text === this.gespeichert) {
      // Alles rückgängig gemacht: Es gibt nichts mehr zu speichern.
      this.uhrenAus()
      this.gesichert = this.version
      if (this.entwurf === null) this.entwurfWeg()
      return this.zeigen('sauber')
    }
    const haengt = this.zustand === 'konflikt' || this.zustand === 'geloescht'
    this.zeigen(haengt ? this.zustand : 'offen')
    clearTimeout(this.entwurfUhr)
    this.entwurfUhr = setTimeout(() => void this.entwurfSichern(this.text), PAUSE_BIS_ENTWURF)
    // Zeichnungen und Konflikte löst der Nutzer. Dort genügt der Entwurf.
    if (!haengt && !this.manuell && !(autosave.art === 'takt' && this.imTakt)) this.bald(autosave.sekunden * 1000, autosave.art === 'takt')
  }

  private bald(pause: number, imTakt = false) {
    clearTimeout(this.uhr)
    this.imTakt = imTakt
    this.uhr = setTimeout(() => void this.sichern(), pause)
  }
  private uhrenAus() {
    clearTimeout(this.uhr)
    clearTimeout(this.entwurfUhr)
    this.imTakt = false
  }

  /** Bringt alles in Sicherheit: in die Datei oder, wenn nur der Nutzer speichert, in den Entwurf. */
  async sichern(): Promise<void> {
    if (!this.manuell) return this.speichern()
    this.uhrenAus()
    if (this.ungespeichert) await this.entwurfSichern(this.text)
  }

  /** Speichert alles bis zum Zeitpunkt des Aufrufs. Läuft nie zweimal gleichzeitig. */
  speichern(): Promise<void> {
    this.uhrenAus()
    return (this.laeuft ??= this.schreiben().finally(() => {
      this.laeuft = null
    }))
  }

  private async schreiben() {
    while (this.version !== this.gesichert) {
      const version = this.version
      const text = this.text
      if (this.zustand === 'konflikt' || this.zustand === 'geloescht') return this.entwurfSichern(text)
      try {
        const g = await this.ablage.schreiben(this.projekt, this.pfad, text, this.format, this.stand, this.pfad)
        if (g.art === 'konflikt') {
          this.zeigen(g.geloescht ? 'geloescht' : 'konflikt')
          return this.entwurfSichern(text)
        }
        this.fertig(g.stand, version, text)
      } catch (e) {
        this.zeigen('fehler', String(e))
        await this.entwurfSichern(text)
        if (!this.zu) this.bald(PAUSE_NACH_FEHLER)
        return
      }
    }
  }

  private fertig(stand: string, version: number, text: string) {
    this.stand = stand
    this.gespeichert = text
    // Ohne Zeichenfläche speichert Texwell wieder von selbst.
    if (!this.beobachter.size && this.ablage === DATEI) this.manuell = false
    this.gesichert = version
    if (version === this.version) this.uhrenAus()
    this.zeigen(version === this.version ? 'sauber' : 'offen')
    useDokumente.setState({ gespeichertUm: new Date() })
    if (this.entwurf === null) this.entwurfWeg()
  }

  /** Nacheinander, sonst überholt das Löschen ein Schreiben und ein alter Entwurf bleibt liegen. */
  private entwurfTun(tun: (projekt: string, pfad: string) => Promise<unknown>) {
    const { projekt } = this, pfad = this.pfad + this.ablage.kennung
    return (this.entwurfFertig = this.entwurfFertig.then(() => tun(projekt, pfad)).catch(() => {}))
  }
  private entwurfWeg() {
    return this.entwurfTun((p, d) => rust.entwurfLoeschen(p, d))
  }
  private async entwurfSichern(text: string) {
    // Einen älteren, noch nicht beantworteten Entwurf nicht ersetzen.
    if (this.entwurf === null && !this.ablage.ohneEntwurf) await this.entwurfTun((p, d) => rust.entwurfSichern(p, d, text))
  }

  /** Vergleicht mit der Datei auf der Platte. Nur ohne eigene Änderungen wird still neu geladen. */
  async abgleichen(): Promise<void> {
    await this.laeuft
    const vorher = this.stand
    let platte = await rust.stand(this.projekt, this.pfad)
    if (platte === null) {
      // Manche Programme löschen beim Speichern kurz und legen neu an.
      await new Promise((ok) => setTimeout(ok, 300))
      platte = await rust.stand(this.projekt, this.pfad)
    }
    if (this.zu) return
    if (this.laeuft || this.stand !== vorher) return this.abgleichen()
    if (platte === this.stand) {
      if (this.zustand === 'geloescht' || this.zustand === 'konflikt') {
        this.zeigen('offen')
        await this.sichern()
        if (this.version === this.gesichert) this.zeigen('sauber')
      }
    } else if (platte === null) this.zeigen('geloescht')
    else if (this.version === this.gesichert) await this.neuLaden()
    else this.zeigen('konflikt')
  }

  /** Übernimmt die Fassung von der Platte. Strg+Z holt die eigene zurück. */
  async neuLaden() {
    const version = this.version
    const t = await this.ablage.lesen(this.projekt, this.pfad)
    if (this.version !== version) return this.zeigen('konflikt')
    const changes = unterschied(this.text, t.text)
    if (changes) this.view.dispatch({ changes, annotations: Transaction.remote.of(true) })
    this.stand = t.stand
    this.gespeichert = this.text
    this.format = t.format
    this.gesichert = this.version
    this.zeigen('sauber')
    if (this.entwurf === null) await this.entwurfWeg()
  }

  async meineBehalten() {
    await this.laeuft
    const version = this.version, text = this.text
    try {
      const g = await this.ablage.schreiben(this.projekt, this.pfad, text, this.format, null, this.pfad)
      if (g.art === 'ok') this.fertig(g.stand, version, text)
      if (this.version !== this.gesichert) this.bald(autosave.sekunden * 1000)
    } catch (e) {
      this.zeigen(this.zustand, String(e))
    }
  }

  /** Legt die eigene Fassung als zweite Datei daneben und lädt die von der Platte. */
  async beideBehalten(): Promise<string> {
    await this.laeuft
    const [, stamm, endung] = /^(.*?)(\.[^./]*)?$/s.exec(this.pfad)!
    for (let nr = 1; ; nr++) {
      const pfad = `${stamm} (meine Fassung${nr > 1 ? ` ${nr}` : ''})${endung ?? ''}`
      if ((await rust.stand(this.projekt, pfad)) !== null) continue
      await this.ablage.schreiben(this.projekt, pfad, this.text, this.format, null, this.pfad)
      await this.neuLaden()
      return pfad
    }
  }

  /** Schreibt den jetzigen Stand in eine andere Datei. Diese hier bleibt, wie sie ist. */
  async kopieSpeichern(ziel: string) {
    const g = await this.ablage.schreiben(this.projekt, ziel, this.text, this.format, null, this.pfad)
    if (g.art !== 'ok') throw 'Die Kopie ließ sich nicht speichern.'
  }

  entwurfUebernehmen() {
    const changes = this.entwurf === null ? null : unterschied(this.text, this.entwurf)
    this.entwurf = null
    this.zeigen()
    if (changes) this.view.dispatch({ changes })
  }

  entwurfVerwerfen() {
    this.entwurf = null
    this.zeigen()
    void this.entwurfWeg()
  }

  umbenannt(pfad: string) {
    this.vergessen()
    if (this.ungespeichert) {
      if (this.entwurf === null) void this.entwurfWeg()
      this.bald(0)
    }
    this.pfad = pfad
    alle.set(pfad, this)
    this.zeigen()
  }

  private vergessen() {
    if (alle.get(this.pfad) === this) alle.delete(this.pfad)
    useDokumente.setState((s) => {
      const { [this.pfad]: _, ...offen } = s.offen
      return { offen }
    })
  }

  /** Schließt und wirft Ungespeichertes weg. */
  verwerfen() {
    this.uhrenAus()
    if (this.entwurf === null) void this.entwurfWeg()
    return this.schliessen(false)
  }

  async schliessen(sichern = true) {
    if (this.zu) return
    if (sichern) await this.sichern()
    this.uhrenAus()
    this.zu = true
    this.vergessen()
    this.view.destroy()
  }
}

export const allesSichern = () => Promise.all(dokumente().map((d) => d.sichern()))
export const allesAbgleichen = () => Promise.all(dokumente().map((d) => d.abgleichen().catch(() => {})))
