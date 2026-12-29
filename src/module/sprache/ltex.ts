// Spricht mit LTeX+ über das Language Server Protocol. Eine Prüfung nach der anderen.
import { rust } from '../../gemeinsam/rust'

export type Ort = { line: number; character: number }
export type Bereich = { start: Ort; end: Ort }
export type Diagnose = { range: Bereich; code: string; message: string }
type Aktion = { kind?: string; edit?: { documentChanges?: { edits: { range: Bereich; newText: string }[] }[] } }
type Nachricht = { id?: number | string; method?: string; params?: any; result?: any; error?: { message: string } }

/** So lange darf eine Antwort dauern. Das erste Kapitel braucht auf einem langsamen PC am längsten. */
const GEDULD = 120_000

export class Ltex {
  private nr = 0
  private antworten = new Map<number, { ok: (w: any) => void; nein: (e: unknown) => void }>()
  private warten: { uri: string; ok: (d: Diagnose[]) => void; nein: (e: unknown) => void } | null = null
  private zu = false
  private lauf = 0
  /** Alles geht der Reihe nach hinaus, auch wenn Rust mehrere Befehle zugleich ausführt. */
  private kette: Promise<unknown> = Promise.resolve()

  private constructor(private einstellungen: () => unknown, private beiEnde: () => void) {}

  static async starten(einstellungen: () => unknown, beiEnde: () => void): Promise<Ltex> {
    const l = new Ltex(einstellungen, beiEnde)
    l.lauf = await rust.spracheStarten((n) => l.empfangen(JSON.parse(n)))
    await l.fragen('initialize', {
      processId: null, rootUri: null,
      capabilities: { workspace: { configuration: true }, textDocument: { codeAction: { codeActionLiteralSupport: { codeActionKind: { valueSet: ['quickfix'] } } } } },
      // Mit `true` käme ein Teil der Einstellungen auf einem eigenen Weg.
      initializationOptions: { customCapabilities: { workspaceSpecificConfiguration: false } },
    })
    l.sagen('initialized', {})
    return l
  }

  private senden(n: Nachricht) {
    this.kette = this.kette.then(() => (this.zu ? null : rust.spracheSenden(this.lauf, JSON.stringify({ jsonrpc: '2.0', ...n })))).catch(() => this.beenden())
  }
  private sagen = (method: string, params: unknown) => this.senden({ method, params })
  private fragen(method: string, params: unknown): Promise<any> {
    return this.mitUhr((ok, nein) => {
      if (this.zu) return nein('beendet')
      const id = ++this.nr
      this.antworten.set(id, { ok, nein })
      this.senden({ id, method, params })
    })
  }
  private mitUhr<T>(tun: (ok: (w: T) => void, nein: (e: unknown) => void) => void): Promise<T> {
    return new Promise<T>((ok, nein) => {
      const uhr = setTimeout(() => { nein('Die Rechtschreibprüfung antwortet nicht.'); this.beenden() }, GEDULD)
      tun((w) => { clearTimeout(uhr); ok(w) }, (e) => { clearTimeout(uhr); nein(e) })
    })
  }

  private empfangen(n: Nachricht) {
    if (n.method === 'texwell/ende') return this.beenden()
    if (n.method === 'textDocument/publishDiagnostics') {
      if (n.params.uri !== this.warten?.uri) return
      this.warten!.ok(n.params.diagnostics)
      this.warten = null
    } else if (n.method && n.id !== undefined) {
      // LTeX+ fragt vor jeder Prüfung nach den Einstellungen. Anderes darf leer bleiben.
      const result = n.method === 'workspace/configuration' ? n.params.items.map(() => this.einstellungen()) : null
      this.senden({ id: n.id, result })
    } else if (n.id !== undefined) {
      const a = this.antworten.get(Number(n.id))
      this.antworten.delete(Number(n.id))
      if (n.error) a?.nein(n.error.message)
      else a?.ok(n.result)
    }
  }

  /** `version` 1 öffnet den Text, jede höhere ersetzt ihn. */
  pruefen(uri: string, version: number, text: string): Promise<Diagnose[]> {
    return this.mitUhr((ok, nein) => {
      if (this.zu) return nein('beendet')
      this.warten = { uri, ok, nein }
      if (version === 1) this.sagen('textDocument/didOpen', { textDocument: { uri, languageId: 'latex', version, text } })
      else this.sagen('textDocument/didChange', { textDocument: { uri, version }, contentChanges: [{ text }] })
    })
  }

  schliessen(uri: string) {
    if (!this.zu) this.sagen('textDocument/didClose', { textDocument: { uri } })
  }

  /** Vorschläge zu einem Fund, der beste zuerst. */
  async vorschlaege(uri: string, d: Diagnose): Promise<{ range: Bereich; newText: string }[]> {
    if (this.zu) return []
    const aktionen: Aktion[] = (await this.fragen('textDocument/codeAction', { textDocument: { uri }, range: d.range, context: { diagnostics: [d] } })) ?? []
    return aktionen.filter((a) => a.kind === 'quickfix.ltex.acceptSuggestions').flatMap((a) => a.edit?.documentChanges?.[0]?.edits[0] ?? [])
  }

  beenden() {
    if (this.zu) return
    this.zu = true
    this.warten?.nein('beendet')
    this.antworten.forEach((a) => a.nein('beendet'))
    this.antworten.clear()
    void rust.spracheBeenden(this.lauf).catch(() => {})
    this.beiEnde()
  }
}
