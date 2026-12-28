# @auxer/flow

<p>
  <a href="https://www.npmjs.com/package/@auxer/flow"><img src="https://img.shields.io/npm/v/@auxer/flow?color=18a058&style=flat-square" alt="npm version" /></a>
  <a href="https://auxer.netlify.app/guide/core"><img src="https://img.shields.io/badge/docs-auxer.netlify.app-18a058?style=flat-square" alt="Documentation" /></a>
  <a href="https://github.com/Protagonistss/auxer/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/@auxer/flow?style=flat-square" alt="MIT License" /></a>
</p>

Framework-agnostic headless flow-chart engine with zero runtime dependencies. Subpath exports keep
the zero-DOM core, auto-layout, Canvas 2D / SVG renderers, and state-machine adapter cleanly
isolated.

## Install

```bash
pnpm add @auxer/flow
```

## Entrypoints

| Import                      | Purpose                                                                              | DOM |
| --------------------------- | ------------------------------------------------------------------------------------ | :-: |
| `@auxer/flow`               | Core store, document validation, controller, registries, spatial index, `buildFrame` | No  |
| `@auxer/flow/layout`        | Layered DAG layout engine & Web Worker protocol                                      | No  |
| `@auxer/flow/renderer`      | `CanvasRenderer`, `SvgRenderer`, `FlowRenderer`, themes                              | Yes |
| `@auxer/flow/state-machine` | State-machine spec adapter (`createStateMachine` / `applyStateMachine`)              | No  |
| `@auxer/flow/testing`       | Deterministic sample & benchmark generators                                          | No  |

## Usage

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

### State Machines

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

Full documentation and interactive demo: **https://auxer.netlify.app/**

## License

MIT
