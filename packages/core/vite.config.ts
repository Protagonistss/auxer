import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vite'
import dts from 'vite-plugin-dts'

export default defineConfig({
  plugins: [dts({ tsconfigPath: './tsconfig.build.json' })],
  build: {
    lib: {
      entry: {
        index: fileURLToPath(new URL('./src/index.ts', import.meta.url)),
        testing: fileURLToPath(new URL('./src/testing.ts', import.meta.url))
      },
      formats: ['es']
    },
    rolldownOptions: {
      output: {
        inlineDynamicImports: false
      }
    }
  }
})
