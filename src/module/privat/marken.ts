// Der Windows-Teil schickt in Claudes Antworten beides: den Platzhalter und die echte Angabe (`zeigen` in zensor.rs).
const MARKE = /\uE000([^\uE001]*)\uE001([^\uE002]*)\uE002/g

/** Nur die echten Angaben, etwa für Pfade und zum Kopieren. */
export const echt = (text: string) => text.replace(MARKE, '$2')
export const hatMarken = (text: string) => text.includes('\uE000')

export type Stueck = string | { platz: string; echt: string }
export function zerlegen(text: string): Stueck[] {
  const aus: Stueck[] = []
  let ab = 0
  for (const m of text.matchAll(MARKE)) {
    if (m.index > ab) aus.push(text.slice(ab, m.index))
    aus.push({ platz: m[1], echt: m[2] })
    ab = m.index + m[0].length
  }
  if (ab < text.length) aus.push(text.slice(ab))
  return aus
}
