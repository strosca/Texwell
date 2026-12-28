import { createReadStream, existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/** Legt die Beilagen von PDF.js (Schriften, Zeichentabellen, Bilddecoder) unter /pdfjs/ ab. */
function pdfjsBeilagen(): Plugin {
  const wurzel = fileURLToPath(new URL('./node_modules/pdfjs-dist/', import.meta.url))
  const ordner = ['cmaps', 'standard_fonts', 'wasm', 'iccs']
  return {
    name: 'pdfjs-beilagen',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (anfrage, antwort, weiter) => {
        const pfad = /^\/([\w-]+\/[\w.-]+)$/.exec(anfrage.url?.split('?')[0] ?? '')?.[1]
        if (!pfad || !ordner.includes(pfad.split('/')[0]) || !existsSync(wurzel + pfad)) return weiter()
        if (pfad.endsWith('.wasm')) antwort.setHeader('Content-Type', 'application/wasm')
        createReadStream(wurzel + pfad).pipe(antwort)
      })
    },
    generateBundle() {
      for (const o of ordner) for (const name of readdirSync(wurzel + o)) this.emitFile({ type: 'asset', fileName: `pdfjs/${o}/${name}`, source: readFileSync(`${wurzel}${o}/${name}`) })
    },
  }
}

export default defineConfig({
  plugins: [react(), pdfjsBeilagen()],
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  test: { environment: 'jsdom', include: ['src/**/*.test.ts'] },
})
