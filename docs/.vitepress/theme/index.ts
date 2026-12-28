import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'

import FlowHeroDemo from '../../src/components/FlowHeroDemo.vue'

import './custom.css'

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('FlowHeroDemo', FlowHeroDemo)
  }
} satisfies Theme
