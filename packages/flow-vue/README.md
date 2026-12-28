# @auxer/flow-vue

<p>
  <a href="https://www.npmjs.com/package/@auxer/flow-vue"><img src="https://img.shields.io/npm/v/@auxer/flow-vue?color=18a058&style=flat-square" alt="npm version" /></a>
  <a href="https://auxer.netlify.app/guide/vue"><img src="https://img.shields.io/badge/docs-auxer.netlify.app-18a058?style=flat-square" alt="Documentation" /></a>
  <a href="https://github.com/Protagonistss/auxer/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/@auxer/flow-vue?style=flat-square" alt="MIT License" /></a>
</p>

Lightweight Vue 3 bindings for [`@auxer/flow`](https://www.npmjs.com/package/@auxer/flow) — zero UI
component library dependencies, zero third-party drag-and-drop runtime dependencies.

## Install

```bash
pnpm add @auxer/flow @auxer/flow-vue
```

Import the stylesheet once in your app entry:

```ts
import '@auxer/flow-vue/style.css'
```

## Standalone `<FlowCanvas>`

Works on its own without a provider:

```vue
<script setup lang="ts">
import { FlowStore } from '@auxer/flow'
import { FlowCanvas } from '@auxer/flow-vue'

const store = new FlowStore()
store.addNodeAt('step', { x: 200, y: 150 })
</script>

<template>
  <div style="height: 480px">
    <FlowCanvas :store="store" backend="svg" interaction="select" viewport="fit" />
  </div>
</template>
```

## Full `<FlowEditor>`

Bundles toolbar, node palette, canvas, minimap and HUD with full prop/event forwarding, slots
(`#toolbar`, `#palette`, `#minimap`, `#hud`, `#overlay`), and built-in i18n (`enUS`, `zhCN`):

```vue
<script setup lang="ts">
import { FlowStore } from '@auxer/flow'
import { FlowEditor, zhCN } from '@auxer/flow-vue'

const store = new FlowStore()
</script>

<template>
  <FlowEditor :store="store" :messages="zhCN" style="height: 100vh" />
</template>
```

## Theming

Override CSS custom properties to match your design system, and pass `:theme="{ ... }"` for live
Canvas/SVG theme updates without remounting:

```css
:root {
  --auxer-accent: #18a058;
  --auxer-surface: #ffffff;
  --auxer-border: rgb(0 0 0 / 9%);
  --auxer-text: rgb(0 0 0 / 82%);
  --auxer-text-muted: rgb(0 0 0 / 45%);
}
```

Full documentation and interactive demo: **https://auxer.netlify.app/**

## License

MIT
