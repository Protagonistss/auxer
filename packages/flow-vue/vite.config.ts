import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import dts from 'vite-plugin-dts'

const DIST_DIR = fileURLToPath(new URL('./dist', import.meta.url))

/**
 * Append explicit `.js` extensions to relative imports/exports inside emitted `.d.ts` files so
 * `@auxer/flow-vue` resolves cleanly under both `node16`/`nodenext` and `bundler` moduleResolution.
 * Note: TypeScript maps `./Foo.vue.js` directly to `./Foo.vue.d.ts`.
 */
const normalizeDtsExtensions = () => {
  for (const name of readdirSync(DIST_DIR)) {
    if (!name.endsWith('.d.ts')) continue
    const file = join(DIST_DIR, name)
    const before = readFileSync(file, 'utf8')
    const after = before.replace(
      /(from\s+['"]|import\(\s*['"])(\.\.?\/[^'"]+)(['"])/g,
      (_match, prefix: string, specifier: string, quote: string) =>
        specifier.endsWith('.js') || specifier.endsWith('.json')
          ? `${prefix}${specifier}${quote}`
          : `${prefix}${specifier}.js${quote}`
    )
    if (after !== before) writeFileSync(file, after, 'utf8')
  }
}

export default defineConfig({
  plugins: [
    vue(),
    dts({
      tsconfigPath: './tsconfig.build.json',
      outDirs: 'dist',
      afterBuild: normalizeDtsExtensions
    })
  ],
  build: {
    lib: {
      entry: fileURLToPath(new URL('./src/index.ts', import.meta.url)),
      formats: ['es'],
      fileName: 'index',
      cssFileName: 'style'
    },
    rolldownOptions: {
      external: [/^vue(\/|$)/, /^@auxer\/flow(\/|$)/]
    }
  }
})
