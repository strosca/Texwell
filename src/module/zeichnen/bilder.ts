// Bilder, auf die ein SVG verweist, als eingebettete Daten.
import { rust } from '../../gemeinsam/rust'
import { XLINK } from './svg'

export async function bildDaten(projekt: string, pfad: string, verweis: string) {
  const teile = pfad.split('/').slice(0, -1)
  for (const t of decodeURI(verweis).split(/[\\/]/)) if (t === '..') teile.pop(); else if (t !== '.') teile.push(t)
  const ziel = teile.join('/'), art = ziel.split('.').pop()!.toLowerCase()
  const b = new Blob([(await rust.dateiRoh(projekt, ziel)) as BlobPart], { type: `image/${art === 'jpg' ? 'jpeg' : art === 'svg' ? 'svg+xml' : art}` })
  return new Promise<string>((ok, nein) => { const l = new FileReader(); l.onload = () => ok(l.result as string); l.onerror = nein; l.readAsDataURL(b) })
}

/** Ersetzt Verweise auf Dateien. Sagt, ob es etwas zu ersetzen gab. */
export async function einbetten(svg: Element, projekt: string, pfad: string) {
  let etwas = false
  for (const b of svg.querySelectorAll('image')) {
    const verweis = b.getAttribute('href') ?? b.getAttributeNS(XLINK, 'href') ?? ''
    if (!verweis || /^[a-z][a-z+.-]+:/i.test(verweis)) continue
    const daten = await bildDaten(projekt, pfad, verweis).catch(() => null)
    if (!daten) continue
    b.removeAttributeNS(XLINK, 'href')
    b.setAttribute('href', daten)
    etwas = true
  }
  return etwas
}
