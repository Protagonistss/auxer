import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'

import Entry from '../../src/components/Entry.vue'

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('Entry', Entry)
  }
} satisfies Theme
