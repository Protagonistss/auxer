# Auxer

A flow-chart engine for the web, written for speed and clean architecture: a headless core,
pluggable edge routers and auto-layout engines, multi-backend renderers (Canvas 2D & vector SVG) and
Vue 3 bindings. It views and edits diagrams with tens of thousands of nodes smoothly.

## Workspace

| Package                                  | Description                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`@auxer/flow`](./packages/flow)         | Headless engine: store with transactional history, O(1) `SpatialHashGrid`, `EdgeRouterRegistry`, snapping, resizing & clipboard; Worker-ready auto-layout (layered DAG / state-machine); `FlowRenderer` contract with offscreen-cached `CanvasRenderer` and accessible vector `SvgRenderer`; `createStateMachine` turns a workbench's states and transitions into a laid-out store. |
| [`@auxer/flow-vue`](./packages/flow-vue) | Vue 3 bindings: `FlowEditor`, `FlowCanvas` (Canvas/SVG + inline editing), `FlowMinimap`, `FlowToolbar`, `FlowHud`, composables.                                                                                                                                                                                                                                                     |
| [`examples`](./examples)                 | Interactive playground and headless Chrome benchmark suite.                                                                                                                                                                                                                                                                                                                         |
| [`docs`](./docs)                         | Documentation site (VitePress).                                                                                                                                                                                                                                                                                                                                                     |

Auxer is framework-agnostic: the engine has no UI framework dependency, and `@auxer/flow-vue` is
the only package that binds one — to Vue and nothing else, no component library. Both `@auxer/*`
packages are published to npm in lockstep; inside the repo their `exports` resolve to the TypeScript
source through the `auxer:source` condition, so the playground and tests use them without a build
step. New domains get a sibling package (`@auxer/<domain>`, plus `<domain>-<framework>` bindings);
shared code is only extracted once two domains actually duplicate it. The layering rules and
contracts live in [docs/design/architecture.md](./docs/design/architecture.md).

## Getting started

Requires Node `^20.19.0 || >=22.12.0` (`.nvmrc` tracks the current 24.x) and pnpm 12 (declared in
`packageManager`).

```bash
pnpm install
pnpm play        # playground on http://localhost:3200
pnpm docs:dev    # documentation on http://localhost:3100
```

## Scripts

| Command                             | What it does                                                                             |
| ----------------------------------- | ---------------------------------------------------------------------------------------- |
| `pnpm build`                        | Build the `@auxer/*` packages                                                            |
| `pnpm typecheck`                    | Type-check every workspace package                                                       |
| `pnpm lint` / `pnpm lint:fix`       | Lint with oxlint (`@ithinku/oxlint-config`)                                              |
| `pnpm boundaries`                   | Check the layering rules of [docs/design/architecture.md](./docs/design/architecture.md) |
| `pnpm api` / `pnpm api:check`       | Rewrite / verify the public API reports in `api/` (CI fails on an unreviewed API change) |
| `pnpm format` / `pnpm format:check` | Format with oxfmt (`@ithinku/oxfmt-config`)                                              |
| `pnpm test` / `pnpm test:watch`     | Run the Vitest suite                                                                     |
| `pnpm coverage`                     | Vitest with V8 coverage                                                                  |
| `pnpm --filter examples bench`      | Replay fixed gestures in headless Chrome and print frame times                           |

## Benchmark

The playground has a benchmark mode, `http://localhost:3200/?bench=1&dataset=1`, that replays a fixed
set of gestures (pan, zoom, drag a node, rubber-band) and reports frame times.
`pnpm --filter examples bench` drives it in headless Chrome; pass `--uncapped` to remove the 60 Hz
frame limit and see the real cost of a frame.

## Toolchain

- **Package manager**: pnpm 12 workspaces, shared versions live in the `catalog` of
  `pnpm-workspace.yaml`.
- **TypeScript**: 6.x on top of `@ithinku/tsconfig`; each package extends the root `tsconfig.json`.
  `@auxer/flow` is checked twice: the whole package with DOM types for the Canvas renderer, and
  everything outside `src/renderer` against `lib: ES2023 + WebWorker` only (`tsconfig.headless.json`),
  so the engine core keeps running in Web Workers and Node.
- **Build**: Vite 8 (library mode) and `vite-plugin-dts`; `api-extractor` rolls the declarations of
  each entry into one file and keeps the public API report in `api/`.
- **Lint / format**: oxlint and oxfmt, configured in `oxlint.config.ts` and `oxfmt.config.ts`.
- **Tests**: Vitest in happy-dom, with `@vue/test-utils` for components. Tests live next to the code
  in `__tests__` folders.
- **Drag and drop** from the palette builds on `@atlaskit/pragmatic-drag-and-drop`.

Dependency build scripts are blocked by default; allow one with `pnpm approve-builds <package>`.

## License

MIT
