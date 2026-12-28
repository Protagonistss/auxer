# @auxer/flow

A headless flow-chart engine with zero UI framework dependencies. The engine core has no DOM
dependency either and runs in browsers, Web Workers and Node; auto-layout and the renderers are
plugins that ship in the same package.

```
FlowDocument ──load──▶ FlowStore ◀──▶ FlowController ◀── pointer / wheel / keyboard (plain objects)
  (JSON)               │     ▲            │
                       │     └─ history   └─ gestures become store transactions
                       ├─ SpatialHashGrid O(1) incremental node & edge spatial indexes
                       ├─ EdgeRouterRegistry pluggable edge routers (bezier / orthogonal / bus / straight)
                       ├─ per-edge geometry cache invalidated only for edges incident to moved nodes
                       └─ subscribe()     "document / nodes / edges / selection / history / viewport / hover"

FlowStore ──buildFrame──▶ FlowFrame ──▶ CanvasRenderer | SvgRenderer
    │
    └─ layoutStore / layeredLayout (pure, Worker-ready) ──▶ positions written back as transactions
```

## Store

```ts
import { FlowStore } from '@auxer/flow'

const store = new FlowStore()
const start = store.addNodeAt('start', { x: 200, y: 80 })
const step = store.addNodeAt('step', { x: 200, y: 240 })
store.connect({ node: start.id, port: 'out' }, { node: step.id, port: 'in' }, 'orthogonal')

store.transaction(() => {
  store.setNodePositions([[step.id, { x: 260, y: 240 }]])
  store.updateNode(step.id, { label: '校验' })
})
store.undo()
```

- Every mutation runs inside a transaction and records its inverse once per entity, so a drag is a
  single undo step.
- Node and edge spatial indexes update incrementally in O(1) per moved entity; moving one node only
  invalidates the edges connected to it.
- Custom edge routers can be registered on `store.edgeRouters` just like custom node types on
  `store.nodeTypes`.

## Frames

`buildFrame(store, { size, dpr, overlay, draggingIds, focusNeighborhood })` performs viewport
culling for both nodes and edges, splits dragged subgraphs and computes focused neighborhoods.

## Layout

Layouts are pure functions over plain data and include a typed Web Worker runner so large diagrams
never block the main thread.

```ts
import { FlowStore, layoutStore } from '@auxer/flow'

const store = new FlowStore()
// ...add nodes and edges...
const result = layoutStore(store, {
  options: { direction: 'LR', autoSwitchWidth: 960 }
})
```

- **Layered DAG & state-machine layout (`layeredLayout`)**:
  - Longest-path ranking with unreachable nodes grouped at the end.
  - Two-pass barycenter crossing reduction.
  - DFS feedback/cycle edge detection with outer routing lanes and 2D label collision avoidance.
  - Multi-source `groupId` edge convergence into one shared `junction` point.
  - Responsive `LR` → `TB` switching via `autoSwitchWidth`.
- **Web Worker runner (`createLayoutWorker` / `attachLayoutWorkerHandler`)**:
  - Typed request/response protocol with serialization helpers and automatic microtask fallback in
    non-Worker environments.

## State machines

Workbenches already keep state machines as data: an enum field's values are the states, one of them is
initial, transitions may start from several states at once. Hand that data over as it is and get a
laid-out store back — nothing is positioned by hand, and the direction follows the container.

```ts
import { applyStateMachine } from '@auxer/flow'

const { store, layout, unreachable } = applyStateMachine(
  store,
  {
    states: ['草稿', '待确认', '已确认', { value: 'dropped', label: '已废弃' }],
    initial: '草稿',
    transitions: [
      { from: '草稿', to: '待确认', action: '提交' },
      {
        from: ['待确认', '已确认'],
        to: '草稿',
        action: '驳回',
        roles: ['manager'],
        visibleOn: '描述不完整'
      }
    ]
  },
  { roles: { manager: '项目经理' }, containerWidth }
)
```

- States become nodes sized to their label; transitions become edges with the action as the label and
  roles (joined with `、`) and the guard as detail lines. Branches of one transition share a group and
  converge on one junction.
- Forward edges leave `out` and enter `in`; feedback loops leave and return through `back` ports along
  the layout's lanes.
- The initial state gets `accent: 'primary'` and a badge, unreachable ones `stroke: 'dashed'`,
  `accent: 'warning'` and a badge, a blank action `accent: 'danger'`. Badges can be renamed or hidden.
- The LR layout is kept as long as it fits the container at 85% or larger; otherwise it switches to TB.
- Malformed specs fail fast with a pointer to the offending entry.

`createStateMachine(spec, options)` builds the same thing into a fresh store.

## Renderers

`FlowRenderer` defines the backend contract (`resize`, `render`, `dispose`). Renderers turn a
`FlowFrame` into pixels or vector SVG.

```ts
import { buildFrame, CanvasRenderer, SvgRenderer } from '@auxer/flow'

// High-throughput Canvas 2D backend (tens of thousands of nodes)
const canvasRenderer = new CanvasRenderer(canvas, { nodeTypes: store.nodeTypes })
canvasRenderer.render(buildFrame(store, { size, dpr, overlay }))
canvasRenderer.dispose()

// Accessible vector SVG backend (embedded diagrams & ARIA roles)
const svgRenderer = new SvgRenderer(svg, { nodeTypes: store.nodeTypes })
svgRenderer.render(buildFrame(store, { size, dpr, overlay }))
svgRenderer.dispose()
```

### Canvas 2D pipeline

1. **Static layer cache** (`StaticLayerCache`): offscreen backing canvas for the grid, idle edges
   and idle nodes, blitted in a single `drawImage` during hover, marquee, focus and node drags.
2. **Zoom & density edge LOD**: attenuates background edge opacity/width at wide overview zooms and
   simplifies rounded shapes below screen-pixel thresholds.
3. **Focus neighborhood & overpass casing**: dims unrelated elements in O(1) and draws highlighted
   incident paths with a background-colored bridge halo, rounded corners (`arcTo`), arrowheads,
   junction dots and multi-line edge labels.
4. **Editor chrome**: 8-point resize handles on single-selected nodes and smart alignment guide
   lines.

### Vector SVG backend

- Reconciles keyed `<g>` element pools against the viewport-culled `FlowFrame`.
- Emits semantic ARIA attributes (`role="group"`, `role="button"`, `aria-label`, `data-node-id`,
  `data-edge-id`) and crisp vector typography.

## Source layout

```
src/
  core.ts        public API of the engine core (store, interaction, geometry, spatial index, frames)
  layout/        auto-layout engines + Worker runner
  renderer/      Canvas 2D and SVG renderers
  index.ts       re-exports all of the above
```

`tsconfig.headless.json` type-checks everything but `renderer/` against `lib: ES2023 + WebWorker`
only, so the engine core cannot grow a DOM dependency by accident.
