import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vite'
import dts from 'vite-plugin-dts'

export default defineConfig({
  plugins: [dts({ tsconfigPath: './tsconfig.build.json', outDirs: '.dts-cache' })],
  build: {
    lib: {
      entry: {
        index: fileURLToPath(new URL('./src/index.ts', import.meta.url)),
        layout: fileURLToPath(new URL('./src/layout/index.ts', import.meta.url)),
        renderer: fileURLToPath(new URL('./src/renderer/index.ts', import.meta.url)),
        'state-machine': fileURLToPath(new URL('./src/adapters/index.ts', import.meta.url)),
        testing: fileURLToPath(new URL('./src/testing.ts', import.meta.url))
      },
      formats: ['es']
    }
  }
})
