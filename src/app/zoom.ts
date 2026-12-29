// Größe der ganzen Oberfläche, wie in VS Code mit Strg und Plus oder Minus.
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { melden } from '../gemeinsam/meldung'
import { rust } from '../gemeinsam/rust'
import { useProjekt } from '../module/projekt/projekt'

const SCHRITT = 5, KLEINST = 50, GROESST = 200
export const zoomProzent = () => useProjekt.getState().einstellungen.zoom ?? 100
let uhr: ReturnType<typeof setTimeout> | undefined

const anwenden = (prozent: number) => void getCurrentWebview().setZoom(prozent / 100).catch(melden)
export const zoomStarten = () => { if (zoomProzent() !== 100) anwenden(zoomProzent()) }

/** 1 größer, -1 kleiner, 0 zurück auf 100 %. */
export function zoomen(richtung: number) {
  const neu = richtung ? Math.min(GROESST, Math.max(KLEINST, zoomProzent() + richtung * SCHRITT)) : 100
  if (neu === zoomProzent()) return
  useProjekt.setState((s) => ({ einstellungen: { ...s.einstellungen, zoom: neu } }))
  anwenden(neu)
  clearTimeout(uhr)
  uhr = setTimeout(() => void rust.zoomMerken(neu).catch(melden), 400)
}
