import { fileURLToPath } from 'node:url'

import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import dts from 'vite-plugin-dts'

export default defineConfig({
  plugins: [vue(), dts({ tsconfigPath: './tsconfig.build.json', outDirs: 'dist/types' })],
  build: {
    lib: {
      entry: fileURLToPath(new URL('./src/index.ts', import.meta.url)),
      formats: ['es'],
      fileName: 'index',
      cssFileName: 'style'
    },
    // The host brings Vue; the engine and the drag-and-drop runtime are dependencies of their own.
    rolldownOptions: {
      external: ['vue', '@auxer/flow', '@atlaskit/pragmatic-drag-and-drop']
    }
  }
})
