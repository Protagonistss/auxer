# @auxer/renderer

Turns a `FlowFrame` from `@auxer/core` into pixels.

```ts
import { CanvasRenderer } from '@auxer/renderer'

const renderer = new CanvasRenderer(canvas, { nodeTypes: store.nodeTypes })
renderer.render(buildFrame(store, { size, dpr, overlay }))
```

`FlowRenderer` is the interface (`resize`, `render`); `CanvasRenderer` is the Canvas 2D
implementation. A WebGL implementation can be added without touching the engine.

## What the Canvas 2D renderer does for speed

- Draws through a transform on the context, so nothing is converted to screen coordinates by hand.
- Strokes all idle edges with a single path and a single `stroke()` call.
- Groups nodes by type to switch the fill style once per group instead of once per node.
- Adapts the grid step to the zoom level, so it never draws thousands of lines when zoomed out.
- Skips labels, ports and arrowhead-sized details once they would be too small on screen.
- Does not allocate per frame: the groups are reused between frames.

The theme is `defaultTheme` plus whatever you pass as `theme`.
