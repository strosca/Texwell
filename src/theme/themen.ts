// Die wählbaren Themes. Ihre Farben stehen in theme.css unter [data-thema='…'].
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
  const bekannt = THEMEN.some((t) => t.id === thema)
  document.documentElement.dataset.thema = bekannt ? thema! : windowsDunkel.matches ? 'dunkel' : 'hell'
}
windowsDunkel.addEventListener('change', () => themaAnwenden(gewaehlt))
