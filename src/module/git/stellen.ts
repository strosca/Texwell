// Zerlegt eine Datei mit den Konfliktzeichen von Git in Stellen, zwischen denen der Nutzer wählt.
export type Stelle = { meine: string[]; andere: string[] }
/** Text dazwischen oder eine Stelle. */
export type Teil = string[] | Stelle
export type Wahl = 'meine' | 'andere' | 'beide'

export const istStelle = (t: Teil): t is Stelle => !Array.isArray(t)

/** `null`, wenn die Zeichen nicht zusammenpassen. Dann hilft nur der Editor. */
export function zerlegen(text: string): Teil[] | null {
  const teile: Teil[] = []
  let frei: string[] = [], stelle: Stelle | null = null
  let ort: 'frei' | 'meine' | 'basis' | 'andere' = 'frei'
  for (const zeile of text.split('\n')) {
    if (/^<{7}( |$)/.test(zeile)) {
      if (ort !== 'frei') return null
      teile.push(frei)
      frei = []
      stelle = { meine: [], andere: [] }
      ort = 'meine'
    } else if (ort === 'meine' && /^\|{7}( |$)/.test(zeile)) ort = 'basis'
    else if ((ort === 'meine' || ort === 'basis') && /^={7}$/.test(zeile)) ort = 'andere'
    else if (/^>{7}( |$)/.test(zeile)) {
      if (ort !== 'andere') return null
      teile.push(stelle!)
      ort = 'frei'
    } else if (ort === 'frei') frei.push(zeile)
    else if (ort !== 'basis') stelle![ort].push(zeile)
  }
  if (ort !== 'frei') return null
  teile.push(frei)
  return teile
}

export function zusammensetzen(teile: Teil[], wahl: Wahl[]) {
  let nr = 0
  return teile.flatMap((t) => {
    if (!istStelle(t)) return t
    const w = wahl[nr++]
    return w === 'beide' ? [...t.meine, ...t.andere] : t[w]
  }).join('\n')
}
