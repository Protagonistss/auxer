# @auxer/core

The headless engine of a flow-chart editor with zero DOM or UI framework dependencies. It runs in
browsers, Web Workers and Node.

```
FlowDocument ──load──▶ FlowStore ◀──▶ FlowController ◀── pointer / wheel / keyboard (plain objects)
  (JSON)               │     ▲            │
                       │     └─ history   └─ gestures become store transactions
                       ├─ SpatialHashGrid O(1) incremental node & edge spatial indexes
                       ├─ EdgeRouterRegistry pluggable edge routers (bezier / orthogonal / bus / straight)
                       ├─ per-edge geometry cache invalidated only for edges incident to moved nodes
                       └─ subscribe()     "document / nodes / edges / selection / history / viewport / hover"
```

## Store

```ts
import { FlowStore } from '@auxer/core'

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
