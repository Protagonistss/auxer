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

## Modes and events

`FlowCanvas` and `FlowEditor` take two orthogonal props instead of a bag of booleans:

- `interaction`: `'edit'` (default) does everything; `'select'` keeps hover, select, pan and zoom but
  blocks edits; `'none'` is a static picture that ignores input and is not focusable.
- `viewport`: `'free'` (default) lets the user pan and zoom; `'fit'` keeps the content fitted to the
  canvas, leaves the wheel to the page and never scales past 100%, like an image with
  `max-width: 100%`.

A diagram embedded in a scrolling document is therefore one line:

```vue
<FlowCanvas :store="store" interaction="select" viewport="fit" backend="svg" />
```

Whatever the mode, the canvas reports what happens on it:

| Event            | Payload                                                    |
| ---------------- | ---------------------------------------------------------- |
| `selectChange`   | ids of the selected nodes and edges                        |
| `hoverChange`    | `{ kind: 'node' \| 'edge' \| 'port', … }` or `null`        |
| `viewportChange` | the new `Viewport`                                         |
| `connect`        | the `FlowEdge` the user just drew from one port to another |
| `editRequest`    | the node or edge that was double-clicked (`'edit'` only)   |

Set `:inline-edit="false"` to answer `editRequest` with your own editor instead of the built-in
label input. A template ref yields a `FlowCanvasHandle` with `fitView()`, `getController()`,
`getSize()` and friends.

## Appearance

Looks are split the way the engine is: nodes and edges carry _semantics_, the theme carries _colors_.

```ts
store.updateNode(draft.id, { appearance: { accent: 'primary', badge: '初始' } })
store.updateNode(orphan.id, {
  appearance: { stroke: 'dashed', accent: 'warning', badge: '没有流转能到这里' }
})
store.updateEdge(edge.id, { accent: 'danger' }) // e.g. a transition that fails validation
```

`accent` is a closed set — `'primary' | 'warning' | 'danger'` — that `theme.accent` maps to colors, so a
document never hard-codes a palette. The Canvas and the SVG backend draw the same cues: an accented
border, a dashed border, a badge on the top-right corner, an accented edge. Theme overrides go down
to a single color: `:theme="{ accent: { danger: '#c92a2a' } }"`.

## Accessibility

Use `backend="svg"` wherever assistive technology matters; it is the accessible path.

- With `interaction="none"` the SVG is one `role="img"`, announced by `ariaLabel` (or a node and
  edge count by default). Nodes carry no roles.
- Otherwise the SVG is a `role="group"` and every node a named `role="button"`.
- The canvas is a single tab stop. Arrow keys walk the selection to the nearest node in that
  direction and pan it into view when it lands off-screen; Enter is a double-click on the selected
  node or edge; Escape clears. Multi-selections are left alone.

## Binding another framework

The engine is framework agnostic: subscribe to the store, convert your framework's events into the
controller's plain input objects, and call `buildFrame` plus a renderer when something changed.
`FlowCanvas.vue` is the reference implementation of exactly that, in about 300 lines.
