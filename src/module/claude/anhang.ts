// Bilder und Dokumente für Claude. Bilder und PDFs gehen direkt mit, Word und Ähnliches als Datei zum Nachlesen.
import { rust } from '../../gemeinsam/rust'

export type Anhang = { id: string; name: string; bild?: string; block: object }

const MB = 1024 * 1024
const BILD = /^image\/(png|jpeg|gif|webp)$/
const base64 = (b: Blob) =>
  new Promise<string>((ok, nein) => {
    const l = new FileReader()
    l.onload = () => ok(String(l.result).split(',')[1] ?? '')
    l.onerror = () => nein(l.error)
    l.readAsDataURL(b)
  })

/** Große Fotos verkleinern: Claude sieht ohnehin nicht mehr Einzelheiten, und die Anfrage bleibt klein. */
async function bildblock(datei: Blob) {
  let b = datei
  const bild = await createImageBitmap(datei)
  const mass = Math.min(1, 2000 / Math.max(bild.width, bild.height))
  if (mass < 1 || datei.size > 3.5 * MB || !BILD.test(datei.type)) {
    const flaeche = new OffscreenCanvas(Math.max(1, Math.round(bild.width * mass)), Math.max(1, Math.round(bild.height * mass)))
    flaeche.getContext('2d')!.drawImage(bild, 0, 0, flaeche.width, flaeche.height)
    b = await flaeche.convertToBlob({ type: 'image/png' })
    if (b.size > 3.5 * MB) b = await flaeche.convertToBlob({ type: 'image/jpeg', quality: 0.85 })
  }
  bild.close()
  const data = await base64(b)
  return { bild: `data:${b.type};base64,${data}`, block: { type: 'image', source: { type: 'base64', media_type: b.type, data } } }
}

const alsText = async (d: File) => {
  if (d.size > MB) return null
  const bytes = new Uint8Array(await d.arrayBuffer())
  if (bytes.includes(0)) return null
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return null }
}

export async function anhaengen(datei: File): Promise<Anhang> {
  const id = crypto.randomUUID()
  const name = datei.name || 'Bild.png'
  if (datei.type.startsWith('image/') && datei.type !== 'image/svg+xml') {
    try {
      return { id, name, ...(await bildblock(datei)) }
    } catch {
      throw `„${name}“ ist kein Bild, das Texwell lesen kann.`
    }
  }
  if (/\.pdf$/i.test(name) && datei.size <= 15 * MB)
    return { id, name, block: { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: await base64(datei) }, title: name } }
  const text = await alsText(datei)
  if (text !== null) return { id, name, block: { type: 'document', source: { type: 'text', media_type: 'text/plain', data: text }, title: name } }
  if (datei.size > 100 * MB) throw `„${name}“ ist zu groß. Bis 100 MB geht es.`
  const pfad = await rust.claudeAnhang(name, new Uint8Array(await datei.arrayBuffer()))
  return { id, name, block: { type: 'text', text: `Angehängte Datei „${name}“: ${pfad}` } }
}
