# @auxer/renderer

Multi-backend rendering engines that turn a `FlowFrame` from `@auxer/core` into pixels or vector
SVG.

```ts
import { CanvasRenderer, SvgRenderer } from '@auxer/renderer'

// High-throughput Canvas 2D backend (tens of thousands of nodes)
const canvasRenderer = new CanvasRenderer(canvas, { nodeTypes: store.nodeTypes })
canvasRenderer.render(buildFrame(store, { size, dpr, overlay }))
canvasRenderer.dispose()

// Accessible vector SVG backend (embedded diagrams & ARIA roles)
const svgRenderer = new SvgRenderer(svg, { nodeTypes: store.nodeTypes })
svgRenderer.render(buildFrame(store, { size, dpr, overlay }))
svgRenderer.dispose()
```

`FlowRenderer` defines the backend contract (`resize`, `render`, `dispose`).

## Canvas 2D Pipeline

1. **Static layer cache** (`StaticLayerCache`): offscreen backing canvas for the grid, idle edges
   and idle nodes, blitted in a single `drawImage` during hover, marquee, focus and node drags.
2. **Zoom & density edge LOD**: attenuates background edge opacity/width at wide overview zooms and
   simplifies rounded shapes below screen-pixel thresholds.
3. **Focus neighborhood & overpass casing**: dims unrelated elements in O(1) and draws highlighted
   incident paths with a background-colored bridge halo, rounded corners (`arcTo`), arrowheads,
   junction dots and multi-line edge labels.
4. **Editor chrome**: 8-point resize handles on single-selected nodes and smart alignment guide
   lines.

## Vector SVG Backend

- Reconciles keyed `<g>` element pools against the viewport-culled `FlowFrame`.
- Emits semantic ARIA attributes (`role="group"`, `role="button"`, `aria-label`, `data-node-id`,
  `data-edge-id`) and crisp vector typography.
