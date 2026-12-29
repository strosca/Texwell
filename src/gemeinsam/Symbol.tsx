const FORMEN = {
  ordner: 'M2 4h4l1.5 2H14v7H2z',
  datei: 'M4 2h5l3 3v9H4zM9 2v3h3',
  bild: 'M2 3h12v10H2zM2 11l4-4 3 3 2-2 3 3',
  klappe: 'M4 6l4 4 4-4',
  neu: 'M3 8h10M8 3v10',
  neuerOrdner: 'M2 4h4l1.5 2H14v7H2zM8 7.5v4M6 9.5h4',
  zu: 'M4 4l8 8M12 4l-8 8',
  regler: 'M2 4.5h6M12 4.5h2M2 11.5h2M8 11.5h6M10 2.7a1.8 1.8 0 100 3.6 1.8 1.8 0 000-3.6zM6 9.7a1.8 1.8 0 100 3.6 1.8 1.8 0 000-3.6z',
  lupe: 'M7 2.5a4.5 4.5 0 100 9 4.5 4.5 0 000-9zM10.3 10.3L14 14',
  stopp: 'M4 4h8v8H4z',
  ziel: 'M8 3.5a4.5 4.5 0 100 9 4.5 4.5 0 000-9zM8 1v4M8 11v4M1 8h4M11 8h4',
  laden: 'M8 2v8M4.5 7L8 10.5 11.5 7M3 13.5h10',
  minus: 'M3 8h10',
  breite: 'M2 3v10M14 3v10M4.5 8h7M6.5 6l-2 2 2 2M9.5 6l2 2-2 2',
  slots: 'M2 3h12v10H2zM6 3v10M6 8h8',
  start: 'M5 3l8 5-8 5z',
  gliederung: 'M3 4h10M5 8h8M5 12h6',
  senden: 'M8 13.5v-11M3.5 7L8 2.5 12.5 7',
  klammer: 'M13.2 7.2L7.6 12.8a3 3 0 01-4.3-4.3l6-6a2 2 0 012.9 2.9l-5.8 5.8a1 1 0 01-1.5-1.5l5.2-5.2',
  terminal: 'M2 3h12v10H2zM4.5 6l2 2-2 2M8 10h3.5',
  funke: 'M8 1.5v4M8 10.5v4M1.5 8h4M10.5 8h4M3.4 3.4l2.7 2.7M9.9 9.9l2.7 2.7M12.6 3.4L9.9 6.1M6.1 9.9l-2.7 2.7',
  stift: 'M3 13l.8-3.2L10.6 3a1.4 1.4 0 012 0l.4.4a1.4 1.4 0 010 2L6.2 12.2zM9.4 4.2l2.4 2.4',
  auswahl: 'M4 2.5l8.5 5-3.8 1L7 12.3z',
  rechteck: 'M2.5 4h11v8h-11z',
  ellipse: 'M8 3.5c3.3 0 6 2 6 4.5s-2.7 4.5-6 4.5S2 10.5 2 8s2.7-4.5 6-4.5z',
  linie: 'M3 13L13 3',
  pfeil: 'M3 13L13 3M7.5 3H13v5.5',
  vieleck: 'M2.5 12.5l3-8 4 5.5 4-7',
  text: 'M3.5 5V3h9v2M8 3v10M6 13h4',
  vorn: 'M2.5 2.5h7v7h-7zM12 6.5h1.5v7h-7V12',
  hinten: 'M6.5 6.5h7v7h-7zM9.5 4V2.5h-7v7H4',
  weg: 'M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.6 9h5.8l.6-9M6.8 7v4M9.2 7v4',
  punkte: 'M3.5 8h.01M8 8h.01M12.5 8h.01',
  haken: 'M3 8.5l3.5 3.5L13 4.5',
  haus: 'M2.5 7.5L8 2.5l5.5 5M4 6.5v7h8v-7',
  chat: 'M2 3h12v8H8l-3 3v-3H2z',
} as const

export type SymbolName = keyof typeof FORMEN

export const Symbol = ({ name, groesse = 15, className = '' }: { name: SymbolName; groesse?: number; className?: string }) => (
  <svg className={`symbol ${className}`} width={groesse} height={groesse} viewBox="0 0 16 16" aria-hidden="true">
    <path d={FORMEN[name]} />
  </svg>
)

export const Logo = ({ groesse = 24 }: { groesse?: number }) => (
  <svg width={groesse} height={groesse} viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="9" cy="12" r="8" fill="var(--akzent)" />
    <circle cx="17" cy="12" r="6" fill="var(--akzent-zwei)" />
  </svg>
)
