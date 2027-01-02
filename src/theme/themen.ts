// Die wählbaren Themes und Akzentfarben, ihre Farben stehen in theme.css. Ein Theme gilt für die ganze App.
export const THEMEN = [
  { id: 'hell', name: 'Texwell hell', dunkel: false },
  { id: 'neutral-hell', name: 'Neutral hell', dunkel: false },
  { id: 'github-hell', name: 'GitHub hell', dunkel: false },
  { id: 'solarized-hell', name: 'Solarized hell', dunkel: false },
  { id: 'dunkel', name: 'Texwell dunkel', dunkel: true },
  { id: 'neutral-dunkel', name: 'Neutral dunkel', dunkel: true },
  { id: 'github-dunkel', name: 'GitHub dunkel', dunkel: true },
  { id: 'solarized-dunkel', name: 'Solarized dunkel', dunkel: true },
  { id: 'nord', name: 'Nord', dunkel: true },
  { id: 'dracula', name: 'Dracula', dunkel: true },
  { id: 'gruvbox', name: 'Gruvbox', dunkel: true },
  { id: 'one-dark', name: 'One Dark', dunkel: true },
] as const

const windowsDunkel = matchMedia('(prefers-color-scheme: dark)')
let gewaehlt: string | null = null

/** Leer heißt: hell oder dunkel, wie in Windows eingestellt. */
export function themaAnwenden(thema: string | null) {
  gewaehlt = thema
  const t = THEMEN.find((t) => t.id === thema), { dataset } = document.documentElement
  // Die Akzentfarben brauchen nur zu wissen, ob es hell oder dunkel ist.
  dataset.art = (t ? t.dunkel : windowsDunkel.matches) ? 'dunkel' : 'hell'
  dataset.thema = t?.id ?? dataset.art
}

export const AKZENTE = [
  { id: 'salbei', name: 'Salbei' }, { id: 'minze', name: 'Minze' }, { id: 'himmel', name: 'Himmel' }, { id: 'flieder', name: 'Flieder' },
  { id: 'rose', name: 'Rosé' }, { id: 'koralle', name: 'Koralle' }, { id: 'pfirsich', name: 'Pfirsich' }, { id: 'honig', name: 'Honig' },
] as const
/** Leer heißt: die Farbe des Themes. */
export function akzentAnwenden(akzent: string | null | undefined) {
  const { dataset } = document.documentElement
  if (AKZENTE.some((a) => a.id === akzent)) dataset.akzent = akzent!
  else delete dataset.akzent
}
windowsDunkel.addEventListener('change', () => themaAnwenden(gewaehlt))
