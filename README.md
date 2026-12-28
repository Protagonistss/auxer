# Auxer

A flow-chart engine for the web, built around clean boundaries and standard packaging: a zero-DOM
headless core, subpath-isolated layout, renderers and domain adapters, plus lightweight Vue 3
bindings.

## Packages & Entrypoints

| Package / Subpath           | Description                                                                                                                                                                        |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@auxer/flow`               | Zero-DOM headless core: `FlowStore` with transactional history & document validation, `FlowController`, `NodeTypeRegistry`, `EdgeRouterRegistry`, `SpatialHashGrid`, `buildFrame`. |
| `@auxer/flow/layout`        | Worker-ready layered DAG & state-machine auto-layout engine.                                                                                                                       |
| `@auxer/flow/renderer`      | `FlowRenderer` contract, offscreen-cached `CanvasRenderer`, accessible `SvgRenderer` and theming.                                                                                  |
| `@auxer/flow/state-machine` | Optional state-machine specification adapter (`createStateMachine` / `applyStateMachine`).                                                                                         |
| `@auxer/flow/testing`       | Deterministic diagram & benchmark generators.                                                                                                                                      |
| `@auxer/flow-vue`           | Vue 3 components (`FlowCanvas`, `FlowEditor`, `FlowToolbar`, `FlowMinimap`, `FlowHud`, `NodePalette`), composables & i18n (`enUS` / `zhCN`).                                       |
| `@auxer/flow-vue/style.css` | Component styles, themeable via `--auxer-*` CSS variables.                                                                                                                         |

See [docs/design/architecture.md](./docs/design/architecture.md) for layering rules and contracts.

## Getting started

Requires Node `^20.19.0 || >=22.12.0` and pnpm 12 (`packageManager`).

```bash
pnpm install
pnpm play        # playground on http://localhost:3200
pnpm docs:dev    # documentation on http://localhost:3100
```

## Scripts

| Command                             | What it does                                                           |
| ----------------------------------- | ---------------------------------------------------------------------- |
| `pnpm build`                        | Build `@auxer/*` packages with final clean JS, CSS & `.d.ts` artifacts |
| `pnpm typecheck`                    | Type-check all workspace packages (including headless zero-DOM check)  |
| `pnpm lint` / `pnpm lint:fix`       | Lint with oxlint                                                       |
| `pnpm format` / `pnpm format:check` | Format with oxfmt                                                      |
| `pnpm boundaries`                   | Enforce layering rules in `scripts/check-boundaries.mjs`               |
| `pnpm test` / `pnpm coverage`       | Run Vitest suite                                                       |
| `pnpm api` / `pnpm api:check`       | Update / verify `@auxer/flow` API report (`api/`)                      |
| `pnpm pkg:check`                    | Verify packed tarballs with `publint` and `@arethetypeswrong/cli`      |
| `pnpm changeset`                    | Create a changeset for lockstep release versioning                     |
| `pnpm release`                      | Build, verify and publish pending changesets                           |

## License

MIT
