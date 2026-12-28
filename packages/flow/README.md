# @auxer/flow

A headless flow-chart engine with zero UI framework dependencies. Subpath exports keep DOM
renderers, layout engines and domain adapters cleanly isolated so the core runs anywhere — browsers,
Web Workers and Node.

## Entrypoints

| Import                      | Purpose                                                                              | DOM required |
| --------------------------- | ------------------------------------------------------------------------------------ | ------------ |
| `@auxer/flow`               | Core store, document validation, controller, registries, spatial index, `buildFrame` | No           |
| `@auxer/flow/layout`        | Layered DAG layout engine & Web Worker protocol                                      | No           |
| `@auxer/flow/renderer`      | `CanvasRenderer`, `SvgRenderer`, `FlowRenderer`, themes                              | Yes          |
| `@auxer/flow/state-machine` | State-machine spec adapter (`createStateMachine` / `applyStateMachine`)              | No           |
| `@auxer/flow/testing`       | Deterministic sample & benchmark generators                                          | No           |

## Quick start

```ts
import { FlowStore, buildFrame } from '@auxer/flow'
import { layoutStore } from '@auxer/flow/layout'
import { CanvasRenderer } from '@auxer/flow/renderer'

const store = new FlowStore()
const start = store.addNodeAt('start', { x: 200, y: 80 })
const step = store.addNodeAt('step', { x: 200, y: 240 })
store.connect({ node: start.id, port: 'out' }, { node: step.id, port: 'in' }, 'orthogonal')

layoutStore(store, { options: { direction: 'TB' } })

const renderer = new CanvasRenderer(canvas, { nodeTypes: store.nodeTypes })
renderer.render(
  buildFrame(store, {
    size: { width: 800, height: 600 },
    dpr: window.devicePixelRatio,
    overlay: { connecting: null, marquee: null }
  })
)
```

## State machines

```ts
import { createStateMachine } from '@auxer/flow/state-machine'

const { store, layout, unreachable } = createStateMachine(
  {
    states: ['draft', 'review', 'approved', { value: 'archived', label: 'Archived' }],
    initial: 'draft',
    transitions: [
      { from: 'draft', to: 'review', action: 'Submit' },
      { from: ['review', 'approved'], to: 'draft', action: 'Reject', roles: ['manager'] }
    ]
  },
  { roles: { manager: 'Manager' }, containerWidth: 960 }
)
```

## License

MIT
