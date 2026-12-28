// Einzige Stelle, an der die Oberfläche mit dem Windows-Teil spricht.
import { Channel, invoke } from '@tauri-apps/api/core'

export type Eintrag = { name: string; pfad: string; kinder: Eintrag[] | null }
export type Format = { crlf: boolean; bom: boolean }
export type Text = { text: string; stand: string; format: Format }
export type Gespeichert = { art: 'ok'; stand: string } | { art: 'konflikt'; geloescht: boolean }
export type Projekt = { pfad: string; name: string; beobachtet: boolean }
export type Thema = 'hell' | 'dunkel'
export type Einstellungen = { zuletzt: string[]; thema: Thema | null; layouts: Record<string, unknown> }

export const rust = {
  projektOeffnen: (pfad: string) => invoke<Projekt>('projekt_oeffnen', { pfad }),
  projektSchliessen: () => invoke<void>('projekt_schliessen'),
  baum: (projekt: string) => invoke<Eintrag[]>('baum_lesen', { projekt }),
  lesen: (projekt: string, pfad: string) => invoke<Text>('datei_lesen', { projekt, pfad }),
  stand: (projekt: string, pfad: string) => invoke<string | null>('datei_stand', { projekt, pfad }),
  schreiben: (projekt: string, pfad: string, text: string, format: Format, erwartet: string | null) =>
    invoke<Gespeichert>('datei_schreiben', { projekt, pfad, text, format, erwartet }),
  dateiAnlegen: (projekt: string, pfad: string) => invoke<void>('datei_anlegen', { projekt, pfad }),
  ordnerAnlegen: (projekt: string, pfad: string) => invoke<void>('ordner_anlegen', { projekt, pfad }),
  umbenennen: (projekt: string, von: string, nach: string) => invoke<void>('umbenennen', { projekt, von, nach }),
  papierkorb: (projekt: string, pfad: string) => invoke<void>('in_papierkorb', { projekt, pfad }),
  entwurfSichern: (projekt: string, pfad: string, text: string) => invoke<void>('entwurf_sichern', { projekt, pfad, text }),
  entwurfLesen: (projekt: string, pfad: string) => invoke<string | null>('entwurf_lesen', { projekt, pfad }),
  entwurfLoeschen: (projekt: string, pfad: string) => invoke<void>('entwurf_loeschen', { projekt, pfad }),
  einstellungen: () => invoke<Einstellungen>('einstellungen_lesen'),
  projektMerken: (pfad: string) => invoke<Einstellungen>('projekt_merken', { pfad }),
  projektVergessen: (pfad: string) => invoke<Einstellungen>('projekt_vergessen', { pfad }),
  layoutMerken: (pfad: string, layout: unknown) => invoke<void>('layout_merken', { pfad, layout }),
  themaMerken: (thema: Thema) => invoke<void>('thema_merken', { thema }),
  claudeStarten: (ordner: string, spalten: number, zeilen: number, beiAusgabe: (b: Uint8Array) => void) => {
    const ausgabe = new Channel<ArrayBuffer | number[]>()
    ausgabe.onmessage = (b) => beiAusgabe(new Uint8Array(b))
    return invoke<void>('claude_starten', { ordner, spalten, zeilen, ausgabe })
  },
  claudeEingabe: (text: string) => invoke<void>('claude_eingabe', { text }),
  claudeGroesse: (spalten: number, zeilen: number) => invoke<void>('claude_groesse', { spalten, zeilen }),
  claudeBeenden: () => invoke<void>('claude_beenden'),
}
