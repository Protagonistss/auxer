import ithinku from '@ithinku/oxlint-config'
import { defineConfig } from 'oxlint'

export default defineConfig({
  extends: [ithinku],
  // `plugins` replaces the inherited list instead of merging it, so the base set is repeated here.
  plugins: ['eslint', 'typescript', 'unicorn', 'oxc', 'vue'],
  env: {
    builtin: true,
    browser: true
  },
  ignorePatterns: [
    ...ithinku.ignorePatterns,
    '**/.vitepress/cache',
    '**/.vitepress/dist',
    '**/dist-ssr',
    '**/components.d.ts'
  ],
  overrides: [
    {
      // Bundler / tool configs run in Node, not in the browser.
      files: ['**/*.config.ts', 'scripts/**/*'],
      env: {
        builtin: true,
        node: true
      }
    }
  ]
})
