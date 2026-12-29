import { create } from 'zustand'

/** Kurzer Hinweis unten rechts. Er verschiebt nichts und verschwindet von selbst. */
export const useMeldung = create<{ text: string; nr: number }>(() => ({ text: '', nr: 0 }))
export const melden = (text: unknown) => useMeldung.setState((s) => ({ text: String((text as Error)?.message ?? text), nr: s.nr + 1 }))
export const meldungWeg = () => useMeldung.setState({ text: '' })
