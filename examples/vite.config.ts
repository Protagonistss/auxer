import vue from '@vitejs/plugin-vue'
import { NaiveUiResolver } from 'unplugin-vue-components/resolvers'
import Components from 'unplugin-vue-components/vite'
import { defineConfig } from 'vite'
import vueDevTools from 'vite-plugin-vue-devtools'

export default defineConfig({
  plugins: [vue(), vueDevTools(), Components({ resolvers: [NaiveUiResolver()] })],
  // The @auxer packages resolve to their TypeScript source inside the repo.
  resolve: { conditions: ['auxer:source'] },
  server: {
    port: 3200
  }
})
