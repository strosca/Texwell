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
