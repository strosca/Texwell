// Alle LaTeX-Texte des Projekts. Grundlage für Hauptdatei, Vervollständigung und Suche.
import { rust, type Projekttext } from '../../gemeinsam/rust'
import { dokumente } from '../editor/dokumente'
import { useProjekt } from './projekt'

let vorrat: { projekt: string; texte: Promise<Projekttext[]> } | null = null

/** Nach jeder Änderung im Projekt aufrufen. Gelesen wird erst wieder bei Bedarf. */
export const texteVeraltet = () => { vorrat = null }

/** Stand auf der Platte, ergänzt um noch nicht gespeicherte Eingaben. */
export async function texte(): Promise<Projekttext[]> {
  const projekt = useProjekt.getState().projekt?.pfad
  if (!projekt) return []
  if (vorrat?.projekt !== projekt) {
    const neu = { projekt, texte: rust.texte(projekt) }
    neu.texte.catch(() => vorrat === neu && texteVeraltet())
    vorrat = neu
  }
  const offen = new Map(dokumente().map((d) => [d.pfad, d.text]))
  return (await vorrat.texte).map((t) => (offen.has(t.pfad) ? { ...t, text: offen.get(t.pfad)! } : t))
}
