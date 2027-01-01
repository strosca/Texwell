// Ein Gerüst ist eine Vorlage aus richtigen LaTeX-Dateien. Es entsteht aus einem Projekt (ableiten.ts),
// der Nutzer sieht es durch, und Claude kann es danach ändern. Claude bekommt nur das Gerüst, nie das Projekt.
import { rust, type Beilagen, type Layoutdateien } from '../../gemeinsam/rust'
import { hauptdateiRaten } from '../projekt/index'
import { projektSchliessen, useProjekt } from '../projekt/projekt'
import { ableiten, type Kapitel } from './ableiten'

export type Geruest = { haupt: string; dateien: Record<string, string>; beilagen: Beilagen; hinweise: string[]; /** Nur nach dem Ableiten: Überschriften des Projekts und welche davon dabei sind. Bleibt auf dem PC. */ kapitel?: Kapitel[]; auswahl?: number[] }

// Beim Wählen der Kapitel zählt der Stand, mit dem begonnen wurde.
let gelesen: { pfad: string; inhalt: Layoutdateien } | null = null
export async function ausProjekt(pfad: string, auswahl?: number[]): Promise<Geruest> {
  if (!auswahl || gelesen?.pfad !== pfad) gelesen = { pfad, inhalt: await rust.layoutQuelle(pfad) }
  const { texte, andere } = gelesen.inhalt
  const { haupt, dateien, beilagen, hinweise, kapitel, auswahl: gewaehlt } = ableiten(texte, andere, useProjekt.getState().einstellungen.projekte[pfad]?.haupt ?? null, auswahl)
  return { haupt, dateien, hinweise, kapitel, auswahl: gewaehlt, beilagen: { projekt: pfad, dateien: beilagen } }
}

/** Eine gespeicherte Vorlage aus fertigen Dateien, zum Bearbeiten. */
export async function ausVorlage(name: string): Promise<Geruest> {
  const { texte, andere } = await rust.layoutLesen(name), haupt = hauptdateiRaten(texte)
  if (!haupt) throw 'Diese Vorlage hat keine Datei mit \\documentclass.'
  return { haupt, dateien: Object.fromEntries(texte.map((t) => [t.pfad, t.text])), beilagen: { layout: name, dateien: Object.fromEntries(andere.map((p) => [p, p])) }, hinweise: [] }
}

let vorgemerkt = ''
/** Schließt das offene Projekt. Die Startseite öffnet danach die Maske und leitet daraus ab. */
export async function vorlageAusProjekt() {
  const pfad = useProjekt.getState().projekt?.pfad
  if (!pfad) return
  vorgemerkt = pfad
  try { await projektSchliessen() } catch (e) { vorgemerkt = ''; throw e }
}
export const vorgemerktesProjekt = () => vorgemerkt
export const vormerkungWeg = () => { vorgemerkt = '' }

const ANLEITUNG = `Du änderst eine Vorlage für LaTeX-Dokumente nach dem Wunsch eines Nutzers. Du bekommst alle Textdateien der Vorlage.
Es ist ein Gerüst mit Platzhaltern wie "Titel der Arbeit" oder "Hier steht dein Text.". Schreib keinen eigenen Inhalt und erfinde keine Namen, das Gerüst bleibt ein Gerüst.

Antworte genau in dieser Form, ohne Markdown und ohne weiteren Text:
HINWEIS: ein bis zwei Sätze auf Deutsch, was du geändert hast oder warum etwas nicht geht
<<<ERSETZEN pfad/der/datei.tex
Text, der genau so und genau einmal in der Datei steht
===
neuer Text dafür
>>>
<<<DATEI pfad/der/datei.tex
vollständiger Inhalt
>>>

Regeln:
- Ändere nur, was der Wunsch verlangt. Alles andere bleibt Zeichen für Zeichen gleich.
- Nimm ERSETZEN für Änderungen an vorhandenen Dateien, mit wenigen ganzen Zeilen. DATEI nur für neue Dateien oder wenn sich fast alles ändert.
- Jeder Block bezieht sich auf den Stand nach den Blöcken davor. Die Zeilen <<<, === und >>> stehen allein.
- Dateien löschen geht nicht. Bilder siehst du nicht, du kennst nur ihre Pfade.
- Pakete nur, wenn sie nötig sind. Kein \\write18 und keine Programmaufrufe. Das Dokument muss danach weiter kompilieren.
- Ist der Wunsch eine Frage oder unklar, antworte nur mit der Zeile HINWEIS.`

export type Zug = { wunsch: string; antwort: string; /** Stand davor, wenn sich etwas geändert hat. */ vorher?: Record<string, string>; fehler?: boolean }

const erlaubt = (pfad: string) => /^[^\\:*?"<>|]+\.(tex|ltx|sty|cls|bib|bst|tikz|def|cfg|clo)$/i.test(pfad) && pfad.split('/').every((t) => t && !t.startsWith('.'))

/** Setzt die Antwort um, ganz oder gar nicht. */
export function umsetzen(antwort: string, bisher: Record<string, string>): { hinweis: string; dateien: Record<string, string> } {
  const text = antwort.replace(/\r\n/g, '\n'), dateien = { ...bisher }
  const nicht = 'Claude hat anders geantwortet als erwartet, deshalb ist nichts geändert. Versuch es noch einmal.'
  const ab = text.search(/^<<<(ERSETZEN|DATEI) /m), hinweis = (ab < 0 ? text : text.slice(0, ab)).replace(/^\s*HINWEIS:\s*/, '').trim()
  let rest = ab < 0 ? '' : text.slice(ab)
  while (rest.trim()) {
    const m = /^\s*<<<(ERSETZEN|DATEI) ([^\n]+)\n([^]*?)\n?^>>>[ \t]*(?:\n|$)/m.exec(rest)
    if (!m || rest.slice(0, m.index).trim()) throw nicht
    rest = rest.slice(m.index + m[0].length)
    const pfad = m[2].trim()
    if (!erlaubt(pfad)) throw `Claude wollte „${pfad}“ ändern. Das geht hier nicht, deshalb ist nichts geändert.`
    if (m[1] === 'DATEI') { dateien[pfad] = `${m[3].trimEnd()}\n`; continue }
    const teile = /^([^]*?)\n===[ \t]*(?:\n([^]*))?$/.exec(m[3])
    if (!teile || !teile[1].trim() || !(pfad in dateien)) throw nicht
    if (dateien[pfad].split(teile[1]).length !== 2) throw nicht
    dateien[pfad] = dateien[pfad].replace(teile[1], () => teile[2] ?? '')
  }
  return { hinweis: hinweis || 'Fertig.', dateien }
}

/** Null, wenn der Nutzer abgebrochen hat. */
export async function aendern(wunsch: string, geruest: Geruest, verlauf: Zug[]) {
  const teile = [
    ...Object.entries(geruest.dateien).map(([pfad, t]) => `<<<DATEI ${pfad}\n${t.trimEnd()}\n>>>`),
    Object.keys(geruest.beilagen.dateien).length ? `Weitere Dateien: ${Object.keys(geruest.beilagen.dateien).slice(0, 200).join(', ')}` : '',
    `Hauptdatei: ${geruest.haupt}`,
    verlauf.length ? `Bisheriges Gespräch, schon umgesetzt:\n${verlauf.filter((z) => !z.fehler).slice(-6).map((z) => `Nutzer: ${z.wunsch}\nDu: ${z.antwort}`).join('\n')}` : '',
    `Wunsch:\n${wunsch}`,
  ]
  const antwort = await rust.layoutEntwerfen(ANLEITUNG, teile.filter(Boolean).join('\n\n'))
  return antwort ? umsetzen(antwort, geruest.dateien) : null
}
