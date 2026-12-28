# @auxer/flow-vue

Lightweight Vue 3 bindings for `@auxer/flow` with zero UI library dependencies.

## Install

```bash
pnpm add @auxer/flow @auxer/flow-vue
```

Import the stylesheet once in your app entry:

```ts
import '@auxer/flow-vue/style.css'
```

## Standalone canvas

`<FlowCanvas>` works on its own — no provider required:

```vue
<script setup lang="ts">
import { FlowStore } from '@auxer/flow'
import { FlowCanvas } from '@auxer/flow-vue'

const store = new FlowStore()
store.addNodeAt('step', { x: 200, y: 150 })
</script>

<template>
  <FlowCanvas :store="store" backend="svg" interaction="select" viewport="fit" />
</template>
```

## Editor shell

`<FlowEditor>` bundles the toolbar, node palette, canvas, minimap and HUD with full prop/event
forwarding, slots (`#toolbar`, `#palette`, `#minimap`, `#hud`, `#overlay`) and built-in i18n
(`enUS`, `zhCN`):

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

Customize built-in chrome with CSS custom properties:

```css
:root {
  --auxer-accent: #18a058;
  --auxer-surface: #ffffff;
  --auxer-border: rgb(0 0 0 / 9%);
  --auxer-text: rgb(0 0 0 / 82%);
  --auxer-text-muted: rgb(0 0 0 / 45%);
}
```

Pass `:theme="{ ... }"` to update Canvas/SVG colors dynamically without re-mounting the renderer.

## License

MIT
