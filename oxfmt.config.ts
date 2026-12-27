import ithinku from '@ithinku/oxfmt-config'
import { defineConfig } from 'oxfmt'

export default defineConfig({
  ...ithinku,
  ignorePatterns: [
    ...ithinku.ignorePatterns,
    '**/.vitepress/cache',
    '**/.vitepress/dist',
    '**/dist-ssr',
    '**/components.d.ts'
  ]
})
