# @auxer/layout

Headless, DOM-free graph auto-layout engines for `@auxer/core`. Layouts are pure functions over
plain data and include a typed Web Worker runner so large diagrams never block the main thread.

```ts
import { FlowStore } from '@auxer/core'
import { layoutStore } from '@auxer/layout'

const store = new FlowStore()
// ...add nodes and edges...
const result = layoutStore(store, {
  options: { direction: 'LR', autoSwitchWidth: 960 }
})
```

## Capabilities

- **Layered DAG & state-machine layout (`layeredLayout`)**:
  - Longest-path ranking with unreachable nodes grouped at the end.
  - Two-pass barycenter crossing reduction.
  - DFS feedback/cycle edge detection with outer routing lanes and 2D label collision avoidance.
  - Multi-source `groupId` edge convergence into one shared `junction` point.
  - Responsive `LR` → `TB` switching via `autoSwitchWidth`.
- **Web Worker runner (`createLayoutWorker` / `attachLayoutWorkerHandler`)**:
  - Typed request/response protocol with serialization helpers and automatic microtask fallback in
    non-Worker environments.
