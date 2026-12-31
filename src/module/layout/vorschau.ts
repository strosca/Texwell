// Übersetzt ein Layout für die Ansicht daneben, kurz nach der letzten Änderung.
import { listen } from '@tauri-apps/api/event'
import { useEffect, useRef, useState } from 'react'
import { rust } from '../../gemeinsam/rust'
import { auswerten } from '../kompilieren/log'
import { engineRaten, hauptdateiRaten } from '../projekt/index'
import type { Angaben } from './angaben'
import { dateien } from './erzeugen'
import type { Geruest } from './geruest'

/** Ein Layout aus Angaben, ein gespeichertes aus fertigen Dateien oder eines, an dem gerade gearbeitet wird. */
export type Muster = { angaben: Angaben } | { vorlage: string } | { geruest: Geruest } | null
export type Vorschau = { laeuft: boolean; pdf: Uint8Array | null; fehler: string[]; hinweis: string }
const LEER: Vorschau = { laeuft: false, pdf: null, fehler: [], hinweis: '' }
const PAUSE = 700

async function uebersetzen(muster: NonNullable<Muster>): Promise<Vorschau | null> {
  const fertig = 'angaben' in muster ? dateien(muster.angaben, true) : 'geruest' in muster ? muster.geruest.dateien : {}
  const texte = !('vorlage' in muster) ? Object.entries(fertig).map(([pfad, text]) => ({ pfad, text })) : (await rust.layoutLesen(muster.vorlage)).texte
  const haupt = 'geruest' in muster ? muster.geruest.haupt : hauptdateiRaten(texte)
  if (!haupt) return { ...LEER, hinweis: 'Diese Vorlage hat keine Datei mit \\documentclass.' }
  const r = await rust.layoutVorschau(fertig, 'vorlage' in muster ? muster.vorlage : null, 'geruest' in muster ? muster.geruest.beilagen : null, haupt, engineRaten(texte.find((t) => t.pfad === haupt)!.text))
  if (r.art === 'abgebrochen') return null
  const probleme = auswerten(r.log, r.literatur, '', haupt, texte, r.art === 'gut').filter((p) => p.art === 'fehler' || p.art === 'klein')
  const pdf = r.art === 'gut' || r.pdfTrotzdem ? await rust.layoutPdf(haupt) : null
  return { laeuft: false, pdf: pdf?.length ? pdf : null, fehler: [...new Set(probleme.map((p) => [p.text, p.original].filter(Boolean).join(' ')))], hinweis: r.hinweis ?? (r.art === 'fehler' && !probleme.length ? 'LaTeX konnte die Vorlage nicht setzen.' : '') }
}

export function useVorschau(muster: Muster): Vorschau {
  const [stand, setStand] = useState(LEER)
  // Das erste PDF ist schon zu sehen, während LaTeX noch Verweise nachzieht.
  useEffect(() => {
    const ab = listen<string>('layout-zwischenstand', (e) => void rust.layoutPdf(e.payload).then((pdf) => { if (pdf.length) setStand((s) => (s.laeuft ? { ...s, pdf } : s)) }).catch(() => {}))
    return () => void ab.then((f) => f())
  }, [])
  const schluessel = JSON.stringify(muster), art = !muster ? '' : 'vorlage' in muster ? muster.vorlage : 'geruest' in muster ? 'geruest' : 'angaben', vorher = useRef('')
  useEffect(() => {
    const sofort = vorher.current !== art
    vorher.current = art
    if (!muster) return setStand(LEER)
    let weg = false
    setStand((s) => ({ ...s, laeuft: true }))
    const uhr = setTimeout(() => void uebersetzen(muster).then((neu) => {
      // Bei einem Fehler bleibt die letzte gute Vorschau stehen.
      if (!weg && neu) setStand((s) => ({ ...neu, pdf: neu.pdf ?? s.pdf }))
    }).catch((e) => { if (!weg) setStand({ ...LEER, hinweis: String(e) }) }), sofort ? 0 : PAUSE)
    return () => { weg = true; clearTimeout(uhr) }
  }, [schluessel])
  return stand
}
