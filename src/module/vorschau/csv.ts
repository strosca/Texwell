/** Liest CSV mit Anführungszeichen. Das Trennzeichen ist das häufigste in der ersten Zeile. */
export function csvLesen(text: string): string[][] {
  text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const kopf = text.slice(0, text.indexOf('\n') + 1 || undefined).replace(/"[^"]*"/g, '')
  const zahl = (z: string) => kopf.split(z).length
  const trenner = [';', ',', '\t'].reduce((a, b) => (zahl(b) > zahl(a) ? b : a))
  const zeilen: string[][] = []
  let zeile: string[] = [], feld = '', inText = false
  const schluss = () => { zeile.push(feld); feld = '' }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inText) {
      if (c !== '"') feld += c
      else if (text[i + 1] === '"') { feld += '"'; i++ }
      else inText = false
    } else if (c === '"' && !feld) inText = true
    else if (c === trenner) schluss()
    else if (c === '\n') { schluss(); zeilen.push(zeile); zeile = [] }
    else feld += c
  }
  if (feld || zeile.length) { schluss(); zeilen.push(zeile) }
  return zeilen.filter((z) => z.length > 1 || z[0])
}
