/** Gibt den Speicher hinter einer Bildadresse frei, mit Abstand: Lädt das Bild noch, ginge es sonst kaputt. */
export const adresseFreigeben = (adresse: string) => void setTimeout(() => URL.revokeObjectURL(adresse), 10_000)
