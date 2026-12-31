// Was beim Übernehmen aus Word auf dem Bildschirm steht.

export const lagetext = (schritt: string, anteil: number | null) => (anteil === null ? `${schritt} …` : `${schritt}, ${Math.min(100, Math.round(anteil * 100))} %`)

/** Der ganze Bericht steht als Kommentar oben in main.tex, hier nur das Wichtigste. */
export function berichttext(hinweise: string[]) {
  const mehr = hinweise.length - 3
  const ende = mehr > 0 ? [`Dazu ${mehr === 1 ? 'ein weiterer Hinweis' : `${mehr} weitere Hinweise`} oben in main.tex.`] : hinweise.length ? ['Das steht auch oben in main.tex.'] : []
  return ['Aus Word übernommen.', ...hinweise.slice(0, 3), ...ende].join(' ')
}
