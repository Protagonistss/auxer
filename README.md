<p align="center">
  <img src="./docs/public/logo.svg" width="88" height="88" alt="Auxer" />
</p>

<h1 align="center">Auxer</h1>

<p align="center">
  Framework-agnostic flow-chart engine for the web — zero-DOM headless core, auto-layout, dual Canvas 2D / SVG renderers, and lightweight Vue 3 bindings.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@auxer/flow"><img src="https://img.shields.io/npm/v/@auxer/flow?label=%40auxer%2Fflow&color=18a058&style=flat-square" alt="@auxer/flow version" /></a>
  <a href="https://www.npmjs.com/package/@auxer/flow-vue"><img src="https://img.shields.io/npm/v/@auxer/flow-vue?label=%40auxer%2Fflow-vue&color=18a058&style=flat-square" alt="@auxer/flow-vue version" /></a>
  <a href="https://github.com/Protagonistss/auxer/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Protagonistss/auxer/ci.yml?branch=main&label=CI&style=flat-square" alt="CI" /></a>
  <a href="https://github.com/Protagonistss/auxer/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/@auxer/flow?style=flat-square" alt="MIT License" /></a>
</p>

<p align="center">
  <a href="https://auxer.netlify.app/">Documentation &amp; Live Demo</a>
  &nbsp;·&nbsp;
  <a href="https://auxer.netlify.app/guide/">Quick Start</a>
  &nbsp;·&nbsp;
  <a href="./docs/design/architecture.md">Architecture</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/Protagonistss/auxer/releases">Releases</a>
</p>

<p align="center">
  <strong>English</strong> &nbsp;|&nbsp; <a href="./README.zh-CN.md">简体中文</a>
</p>

---

## Highlights

- **Zero-DOM Headless Core** — Runs identically in browsers, Web Workers, and Node.js with read-only state views, fail-fast document validation, exact transactional undo/redo, and O(1) spatial hash indexing.
- **Clean Subpath Exports** — Core, layout, renderers, and domain adapters are isolated via standard `package.json#exports` with zero unused code leakage.
- **Dual Renderers with Parity** — Offscreen-cached **Canvas 2D** for tens of thousands of nodes, plus vector **SVG** with full ARIA accessibility and keyed DOM pooling; both support live `setTheme()` updates.
- **Worker-Ready Auto-Layout** — Layered DAG and state-machine layout with feedback loop lanes, multi-source edge convergence (`junction`), and automatic `LR`/`TB` orientation switching.
- **Lightweight Vue 3 Bindings** — Zero UI library or third-party drag-and-drop runtime dependencies; standalone `<FlowCanvas>`, customizable `<FlowEditor>` with slots, built-in `enUS` / `zhCN` i18n, and `--auxer-*` CSS tokens.
- **Verified Packaging** — Every release is gated by `oxlint`, `oxfmt`, layering boundary checks, headless zero-DOM typechecking, `publint --strict`, and `@arethetypeswrong/cli` (`node16` + `bundler`).

## Packages & Entrypoints

| Import                                   | Description                                                                                                               | DOM |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | :-: |
| [`@auxer/flow`](./packages/flow)         | Headless core: `FlowStore`, `validateDocument`, `FlowController`, registries, spatial index, `buildFrame`                 | No  |
| `@auxer/flow/layout`                     | Layered DAG auto-layout engine and typed Web Worker runner                                                                | No  |
| `@auxer/flow/renderer`                   | `FlowRenderer` contract, `CanvasRenderer`, `SvgRenderer`, theming                                                         | Yes |
| `@auxer/flow/state-machine`              | Declarative state-machine adapter (`createStateMachine` / `applyStateMachine`)                                            | No  |
| `@auxer/flow/testing`                    | Deterministic sample and benchmark diagram generators                                                                     | No  |
| [`@auxer/flow-vue`](./packages/flow-vue) | Vue 3 components (`FlowCanvas`, `FlowEditor`, `FlowToolbar`, `FlowMinimap`, `FlowHud`, `NodePalette`), composables & i18n | Yes |
| `@auxer/flow-vue/style.css`              | Component styles, themeable via `--auxer-*` CSS variables                                                                 | Yes |

## Quick Start

### Install

```bash
pnpm add @auxer/flow @auxer/flow-vue
```

### Vue 3

Import the stylesheet once in your app entry:

```ts
import '@auxer/flow-vue/style.css'
```

Use `<FlowCanvas>` standalone (no provider required) or `<FlowEditor>` for the full editor shell:

```vue
<script setup lang="ts">
import { FlowStore } from '@auxer/flow'
import { FlowCanvas } from '@auxer/flow-vue'

const store = new FlowStore()
const start = store.addNodeAt('start', { x: 200, y: 100 })
const step = store.addNodeAt('step', { x: 200, y: 240 })
store.connect({ node: start.id, port: 'out' }, { node: step.id, port: 'in' }, 'orthogonal')
</script>

<template>
  <div style="height: 480px">
    <FlowCanvas :store="store" backend="svg" interaction="edit" viewport="free" />
  </div>
</template>
```

### State Machines in One Call

```ts
import { createStateMachine } from '@auxer/flow/state-machine'

const { store, layout, unreachable } = createStateMachine(
  {
    states: ['draft', 'review', 'approved', { value: 'archived', label: 'Archived' }],
    initial: 'draft',
    transitions: [
      { from: 'draft', to: 'review', action: 'Submit' },
      { from: 'review', to: 'approved', action: 'Approve', roles: ['manager'] },
      { from: ['review', 'approved'], to: 'archived', action: 'Archive' }
    ]
  },
  { roles: { manager: 'Manager' }, containerWidth: 960 }
)
```

## Architecture

```text
@auxer/flow                 L0  Headless core (zero DOM, zero deps)
├── /layout                 L1  Pure layout engine + Web Worker protocol
├── /renderer               L1  Canvas 2D & SVG renderers (DOM only)
└── /state-machine          L3  Optional domain adapter

@auxer/flow-vue             L2  Vue 3 bindings (peer: vue ^3.4.0)
└── /style.css                  Standalone CSS tokens & chrome styles
```

Layering boundaries are enforced automatically in CI via `pnpm boundaries` and `tsconfig.headless.json`. See [docs/design/architecture.md](./docs/design/architecture.md) for the full design contract.

## Development

Requires **Node `^20.19.0 || >=22.12.0`** and **pnpm 12**.

```bash
pnpm install
pnpm play        # interactive playground (http://localhost:3200)
pnpm docs:dev    # VitePress docs (http://localhost:3100)
```

| Script                            | Purpose                                                        |
| --------------------------------- | -------------------------------------------------------------- |
| `pnpm build`                      | Build `@auxer/*` packages with final ESM, CSS & `.d.ts` output |
| `pnpm typecheck`                  | Type-check all workspaces including headless zero-DOM check    |
| `pnpm lint` / `pnpm format:check` | Lint (`oxlint`) and format check (`oxfmt`)                     |
| `pnpm boundaries`                 | Enforce strict L0/L1/L2/L3 import layering rules               |
| `pnpm test` / `pnpm coverage`     | Run Vitest unit, property, parity & component tests            |
| `pnpm pkg:check`                  | Validate packed tarballs with `publint --strict` and `attw`    |
| `pnpm changeset`                  | Record a lockstep release changeset                            |

## License

[MIT](./LICENSE) © [Protagonistss](https://github.com/Protagonistss)
