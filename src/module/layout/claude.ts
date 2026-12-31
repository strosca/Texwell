// Claude füllt die Angaben eines Layouts aus. Es bekommt nur die Beschreibung und die Einstellungen,
// kein Projekt und keine persönlichen Angaben.
import { rust } from '../../gemeinsam/rust'
import { alsAnleitung, pruefen, type Angaben } from './angaben'

/** Bleiben auf dem PC. */
export const PERSOENLICH = ['titel', 'untertitel', 'autor', 'matrikel', 'betreuer']

const ANLEITUNG = `Du legst das Aussehen eines LaTeX-Dokuments fest, nach der Beschreibung eines Nutzers.
Du schreibst kein LaTeX-Dokument, sondern füllst Felder aus. Texwell erzeugt daraus eine KOMA-Script-Klasse mit pdfLaTeX.
Antworte nur mit einem JSON-Objekt, ohne Text davor oder danach:
{"name": "kurzer Name, höchstens vier Wörter", "hinweis": "ein bis zwei Sätze auf Deutsch: was du gewählt hast und was mit den Feldern nicht geht", "angaben": {"feld": wert}}

Regeln:
- "angaben" enthält immer alle Felder, die gelten sollen. Gibt es schon Einstellungen, übernimm sie unverändert und ändere nur, was der Nutzer möchte.
- Fülle nur aus, was die Beschreibung verlangt oder was dafür nötig ist. Alles andere weglassen, dann gilt die Vorgabe von LaTeX.
- Bezieht sich der Nutzer auf eine bekannte Vorgabe (zum Beispiel APA, IEEE, DIN 5008 oder "typische Bachelorarbeit"), setze ihre üblichen Werte.
- "zusatz" nur, wenn kein anderes Feld passt. Darin stehen gewöhnliche Vorspannzeilen für pdfLaTeX, ohne \\documentclass, ohne \\input und ohne Programmaufrufe.

Felder:

${alsAnleitung()}`

export type Entwurf = { name: string; hinweis: string; angaben: Angaben }

/** Liest die Antwort. Alles Ungültige fällt weg, Persönliches bleibt, wie der Nutzer es hat. */
export function antwortLesen(text: string, bisher: Angaben): Entwurf {
  let roh: { name?: unknown; hinweis?: unknown; angaben?: unknown }
  try {
    roh = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
  } catch {
    throw 'Claude hat anders geantwortet als erwartet. Versuch es noch einmal oder beschreibe es genauer.'
  }
  const angaben = pruefen(roh.angaben)
  if (!Object.keys(angaben).length) throw typeof roh.hinweis === 'string' && roh.hinweis ? roh.hinweis : 'Claude hat keine Einstellungen gefunden, die zur Beschreibung passen.'
  const eigenes = Object.fromEntries(PERSOENLICH.filter((id) => bisher[id] !== undefined).map((id) => [id, bisher[id]]))
  return { name: typeof roh.name === 'string' ? roh.name.trim() : '', hinweis: typeof roh.hinweis === 'string' ? roh.hinweis : '', angaben: { ...angaben, ...eigenes } }
}

/** Null, wenn der Nutzer abgebrochen hat. */
export async function entwerfen(wunsch: string, bisher: Angaben): Promise<Entwurf | null> {
  const offen = Object.fromEntries(Object.entries(bisher).filter(([id]) => !PERSOENLICH.includes(id)))
  const antwort = await rust.layoutEntwerfen(ANLEITUNG, `${Object.keys(offen).length ? `Bisherige Einstellungen:\n${JSON.stringify(offen, null, 1)}\n\n` : ''}Beschreibung:\n${wunsch}`)
  return antwort ? antwortLesen(antwort, bisher) : null
}
