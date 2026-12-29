// Schneidet PNG und JPEG zu. Die Auflösung (dpi) bleibt, denn von ihr hängt die Größe im Dokument ab.
import type { Rahmen } from '../../gemeinsam/rust'

/** Auflösung des Originals in die neue Datei übernehmen. */
export function aufloesungUebernehmen(alt: Uint8Array, neu: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  if (alt[0] === 0xff) {
    // JPEG: Einheit und Werte stehen im JFIF-Kopf immer an derselben Stelle. Ohne diesen Kopf gelten 72 dpi.
    const jfif = (b: Uint8Array) => b[2] === 0xff && b[3] === 0xe0 && b[6] === 0x4a
    if (jfif(neu)) neu.set(jfif(alt) ? alt.subarray(13, 18) : [1, 0, 72, 0, 72], 13)
    return neu
  }
  const sicht = new DataView(alt.buffer, alt.byteOffset, alt.byteLength)
  for (let i = 8; i + 12 <= alt.length; ) {
    const lang = sicht.getUint32(i), art = String.fromCharCode(...alt.subarray(i + 4, i + 8))
    if (art === 'IDAT' || art === 'IEND') break
    if (art === 'pHYs') {
      // Der ganze Abschnitt samt Prüfsumme kommt hinter den Kopf, der immer 33 Bytes lang ist.
      const teil = alt.subarray(i, i + 12 + lang), aus = new Uint8Array(neu.length + teil.length)
      aus.set(neu.subarray(0, 33))
      aus.set(teil, 33)
      aus.set(neu.subarray(33), 33 + teil.length)
      return aus
    }
    i += 12 + lang
  }
  return neu
}

/** Rahmen in ganzen Bildpunkten: links, oben, Breite, Höhe. */
export function inPunkten([l, o, r, u]: Rahmen, b: number, h: number) {
  const x = Math.min(b - 1, Math.round(l * b)), y = Math.min(h - 1, Math.round(o * h))
  return [x, y, Math.max(1, Math.round(r * b) - x), Math.max(1, Math.round(u * h) - y)] as const
}

export async function bildSchneiden(bytes: Uint8Array<ArrayBuffer>, pfad: string, rahmen: Rahmen) {
  const type = /\.png$/i.test(pfad) ? 'image/png' : 'image/jpeg'
  const bild = await createImageBitmap(new Blob([bytes], { type }))
  const [x, y, b, h] = inPunkten(rahmen, bild.width, bild.height)
  const flaeche = new OffscreenCanvas(b, h)
  flaeche.getContext('2d')!.drawImage(bild, -x, -y)
  bild.close()
  const neu = new Uint8Array(await (await flaeche.convertToBlob({ type, quality: 0.95 })).arrayBuffer())
  return aufloesungUebernehmen(bytes, neu)
}
