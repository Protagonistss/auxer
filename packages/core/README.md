# @auxer/core

The engine of a flow-chart editor, and it knows nothing about pixels. It has no dependency on the DOM,
on Vue or on any renderer, so it runs in a worker, in Node (for tests) and under any UI framework.

```
FlowDocument ──load──▶ FlowStore ◀──▶ FlowController ◀── pointer / wheel / keyboard (plain objects)
  (JSON)               │     ▲            │
                       │     └─ history   └─ gestures become store transactions
                       ├─ Quadtree        node hit-testing and viewport culling
                       ├─ edge geometry   cached per edge, recomputed only when its endpoints move
                       └─ subscribe()     "nodes / edges / selection / viewport / hover changed"
```

## Store

```ts
import { FlowStore } from '@auxer/core'

const store = new FlowStore()
const start = store.addNodeAt('start', { x: 200, y: 80 })
const step = store.addNodeAt('step', { x: 200, y: 240 })
store.connect({ node: start.id, port: 'out' }, { node: step.id, port: 'in' })

store.transaction(() => {
  store.setNodePositions([[step.id, { x: 260, y: 240 }]])
  store.updateNode(step.id, { label: '校验' })
})
store.undo()

store.subscribe((change) => {
  if (change.type === 'nodes') repaint(change.ids)
})
```

- Every mutation records how to undo itself. Mutations inside one `begin()` / `commit()` form one
  history entry, and a node touched several times in a transaction is only recorded once, so a whole
  drag is a single undo step.
- `cancel()` (or an exception inside `transaction()`) rolls everything back.
- Selection, hover and viewport are part of the store but never of the history.
- `queryNodes(rect)` answers from a quadtree that is rebuilt lazily, only after nodes moved.
- `edgeGeometry(id)` is cached per edge and versioned, so panning and zooming never re-route anything.

## Controller

`FlowController` turns input into store changes. It takes plain objects instead of DOM events:

```ts
const controller = new FlowController({ store, getSize, requestRender })
controller.pointerDown({ x, y, button: 0, buttons: 1, shiftKey: false /* … */ })
controller.wheel({ x, y, deltaX: 0, deltaY: -100, deltaMode: 0, ctrlKey: false })
controller.keyDown({ key: 'z', code: 'KeyZ', ctrlKey: true /* … */ })
```

| Input                                                | Result                                                |
| ---------------------------------------------------- | ----------------------------------------------------- |
| Click a node / edge                                  | Select it (Shift toggles)                             |
| Drag a node                                          | Move the selection, one history entry for the gesture |
| Drag from a port                                     | Draw an edge; drop on another port to connect         |
| Drag the background                                  | Pan (Shift-drag rubber-band selects instead)          |
| Wheel                                                | Zoom around the pointer                               |
| Space held                                           | Pan instead of anything else                          |
| Delete, Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y, Ctrl+A, Escape | As usual                                              |

## Frames

`buildFrame(store, { size, dpr, overlay })` collects what a renderer needs for one frame and leaves
out everything outside the viewport. It is pure, which keeps culling testable.

## Testing helpers

`@auxer/core/testing` exports `createRandomFlow()`, a seeded generator for layered diagrams, used by
the benchmark page.
