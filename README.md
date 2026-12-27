# Auxer

A flow-chart engine for the web, written for speed and clean architecture: a headless core,
pluggable edge routers and auto-layout engines, multi-backend renderers (Canvas 2D & vector SVG) and
Vue 3 bindings. It views and edits diagrams with tens of thousands of nodes smoothly.

## Workspace

| Package                                  | Description                                                                                                                      |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| [`@auxer/core`](./packages/core)         | Headless engine: store with transactional history, O(1) `SpatialHashGrid`, `EdgeRouterRegistry`, snapping, resizing & clipboard. |
| [`@auxer/layout`](./packages/layout)     | Pure, Worker-ready auto-layout engines: layered DAG / state-machine layout with cycle lanes, junction merging & label avoidance. |
| [`@auxer/renderer`](./packages/renderer) | `FlowRenderer` contract with layered offscreen-cached `CanvasRenderer` and accessible vector `SvgRenderer`.                      |
| [`@auxer/vue`](./packages/vue)           | Vue 3 bindings: `FlowEditor`, `FlowCanvas` (Canvas/SVG + inline editing), `FlowMinimap`, `FlowToolbar`, `FlowHud`, composables.  |
| [`@auxer/shared`](./packages/shared)     | Type guards and small helpers, published to npm.                                                                                 |
| `@auxer/parser`                          | Import and export. Placeholder.                                                                                                  |
| [`examples`](./examples)                 | Interactive playground and headless Chrome benchmark suite.                                                                      |
| [`docs`](./docs)                         | Documentation site (VitePress).                                                                                                  |

`@auxer/core`, `layout`, `renderer`, `vue` and `parser` are private and resolve to their TypeScript
source, so the playground and tests use them without a build step. Only `@auxer/shared` is built
before publishing.

## Getting started

Requires Node `^20.19.0 || >=22.12.0` (`.nvmrc` tracks the current 24.x) and pnpm 12 (declared in
`packageManager`).

```bash
pnpm install
pnpm play        # playground on http://localhost:3200
pnpm docs:dev    # documentation on http://localhost:3100
```

## Scripts

| Command                             | What it does                                                   |
| ----------------------------------- | -------------------------------------------------------------- |
| `pnpm build`                        | Build the `@auxer/*` packages                                  |
| `pnpm typecheck`                    | Type-check every workspace package                             |
| `pnpm lint` / `pnpm lint:fix`       | Lint with oxlint (`@ithinku/oxlint-config`)                    |
| `pnpm format` / `pnpm format:check` | Format with oxfmt (`@ithinku/oxfmt-config`)                    |
| `pnpm test` / `pnpm test:watch`     | Run the Vitest suite                                           |
| `pnpm coverage`                     | Vitest with V8 coverage                                        |
| `pnpm --filter examples bench`      | Replay fixed gestures in headless Chrome and print frame times |

## Benchmark

The playground has a benchmark mode, `http://localhost:3200/?bench=1&dataset=1`, that replays a fixed
set of gestures (pan, zoom, drag a node, rubber-band) and reports frame times.
`pnpm --filter examples bench` drives it in headless Chrome; pass `--uncapped` to remove the 60 Hz
frame limit and see the real cost of a frame.

## Toolchain

- **Package manager**: pnpm 12 workspaces, shared versions live in the `catalog` of
  `pnpm-workspace.yaml`.
- **TypeScript**: 6.x on top of `@ithinku/tsconfig`; each package extends the root `tsconfig.json`.
  The core and layout packages compile against `lib: ES2023` with no DOM or Node APIs.
- **Build**: Vite 8 (library mode) and `vite-plugin-dts`.
- **Lint / format**: oxlint and oxfmt, configured in `oxlint.config.ts` and `oxfmt.config.ts`.
- **Tests**: Vitest in happy-dom, with `@vue/test-utils` for components. Tests live next to the code
  in `__tests__` folders.
- **Drag and drop** from the palette builds on `@atlaskit/pragmatic-drag-and-drop`.

Dependency build scripts are blocked by default; allow one with `pnpm approve-builds <package>`.

## License

MIT
