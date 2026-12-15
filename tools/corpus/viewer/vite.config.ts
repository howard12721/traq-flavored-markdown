import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import react from '@vitejs/plugin-react'
import { defineConfig, normalizePath } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

const sui =
  process.env.TRAQ_SUI_DIR ??
  fileURLToPath(new URL('../../../../traQ_S-UI', import.meta.url))
const fonts = normalizePath(path.resolve(sui, 'public/fonts'))

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  // Prefer S-UI's generated M PLUS 1p with Windows hinting removed.
  resolve: {
    alias: existsSync(`${fonts}/fonts.css`)
      ? { './preview/m-plus.css': `${fonts}/fonts.css`, '/fonts': fonts }
      : {}
  },
  plugins: [react(), viteSingleFile()],
  build: {
    outDir: '../dist',
    emptyOutDir: true
  }
})
