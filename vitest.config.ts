import { fileURLToPath } from 'node:url'

import vue from '@vitejs/plugin-vue'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [vue()],
  // The @auxer packages resolve to their TypeScript source inside the repo.
  resolve: { conditions: ['auxer:source'] },
  test: {
    root: fileURLToPath(new URL('.', import.meta.url)),
    environment: 'happy-dom',
    include: [
      'packages/*/src/**/*.{test,spec}.{ts,tsx}',
      'packages/*/tests/**/*.{test,spec}.{ts,tsx}'
    ],
    exclude: [...configDefaults.exclude, 'examples/**', 'docs/**', 'e2e/**']
  }
})
