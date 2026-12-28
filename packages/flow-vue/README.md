# @auxer/flow-vue

Vue bindings for `@auxer/flow`: a canvas, composables and an editor shell.

## Editor

```vue
<script setup lang="ts">
import { FlowStore } from '@auxer/flow'
import { FlowEditor } from '@auxer/flow-vue'

const store = new FlowStore()
</script>

<template>
  <FlowEditor class="my-editor" :store="store" />
</template>

<style scoped>
/* The editor fills its container; the container needs a height of its own. */
.my-editor {
  height: 100%;
}
</style>
```

`FlowEditor` is a toolbar, a palette of node types, the canvas and a HUD with frame statistics.
Drag a palette item onto the canvas to create a node; dropping it while a node is selected wires the
new node behind the selected one.

## Pieces

- `FlowCanvas` renders on demand: it draws a frame when something changed and never otherwise.
  It accepts plain pointer, wheel and keyboard input and owns the `FlowController`.
- `NodePalette`, `FlowToolbar`, `FlowHud` can be used on their own, or replaced. They are plain
  elements styled with CSS variables (`--flow-accent`) and depend on no component library.
- `useFlowStore()`, `useFlowController()`, `useViewport()`, `useSelection()`, `useHistory()`,
  `useCounts()` are reactive views on the store for your own panels.

## Binding another framework

The engine is framework agnostic: subscribe to the store, convert your framework's events into the
controller's plain input objects, and call `buildFrame` plus a renderer when something changed.
`FlowCanvas.vue` is the reference implementation of exactly that, in about 300 lines.
