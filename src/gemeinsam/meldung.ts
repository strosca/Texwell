import { create } from 'zustand'

/** Hinweis unter der Kopfleiste. Bleibt stehen, bis er geschlossen wird. */
export const useMeldung = create<{ text: string }>(() => ({ text: '' }))
export const melden = (text: unknown) => useMeldung.setState({ text: String(text) })
