# 架构准则

Auxer 是**图表的文档格式 + 无头引擎 + 渲染契约**。框架绑定只做绑定，领域适配只做映射。

## 分层与子路径入口

| 层      | 位置                                                            | 公开入口                                       | 允许依赖               | 强制方式                                               |
| ------- | --------------------------------------------------------------- | ---------------------------------------------- | ---------------------- | ------------------------------------------------------ |
| L0 内核 | `packages/flow/src`（`layout/`、`renderer/`、`adapters/` 除外） | `@auxer/flow`                                  | 零运行时依赖，禁止 DOM | `tsconfig.headless.json`、`pnpm boundaries`            |
| L1 布局 | `packages/flow/src/layout`                                      | `@auxer/flow/layout`                           | 零运行时依赖，禁止 DOM | `tsconfig.headless.json`、`pnpm boundaries`            |
| L1 渲染 | `packages/flow/src/renderer`                                    | `@auxer/flow/renderer`                         | 零运行时依赖（仅 DOM） | `pnpm boundaries`（经 `core.ts` 访问内核）             |
| L3 适配 | `packages/flow/src/adapters`                                    | `@auxer/flow/state-machine`                    | 零运行时依赖，禁止 DOM | `pnpm boundaries`（经 `core.ts` 与 `layout/index.ts`） |
| L2 绑定 | `packages/flow-vue/src`                                         | `@auxer/flow-vue`、`@auxer/flow-vue/style.css` | `vue`、`@auxer/flow`   | `pnpm boundaries`                                      |

## 核心契约

1. **文档校验与强异常安全**：`FlowDocument` (`version: 1`) 是唯一交换格式；`FlowStore.load()` 先通过 `validateDocument()` 校验重复 ID、未知节点类型、悬空端点与端口，失败时保持原状态不变。
2. **只读视图 + 精确事务**：`FlowStore` 的 `nodes` / `edges` / `selection` / `viewport` / `hover` 仅暴露只读视图，所有变更必须经事务方法；同一事务内的任意混合变更均精确可撤销/重做，嵌套 `recordHistory: false` 操作不破坏外层事务。
3. **响应式节点类型与节点级端口**：`NodeTypeRegistry` 支持订阅通知，`FlowStore` 自动失效边几何缓存；节点可通过 `FlowNode.ports` 覆盖类型默认端口，不再需要覆写全局类型定义。
4. **命名正交、无冲突**：
   - 内核手势状态机状态：`GestureState`（`'idle' | 'panning' | 'dragging' | 'resizing' | 'marquee' | 'connecting'`）
   - 绑定层交互权限：`InteractionMode`（`'edit' | 'select' | 'none'`）
   - 绑定层视口控制：`ViewportMode`（`'free' | 'fit'`）
5. **独立组件与主题热更新**：`FlowCanvas` 可独立使用无需 `provideFlow()`；双渲染器均支持 `setTheme()` 热更新；绑定层零 UI 库依赖、零重型第三方拖放依赖，样式经 `@auxer/flow-vue/style.css` 显式导出，支持 `--auxer-*` CSS 变量与 `messages` 国际化。

## 质量与发布门禁

- **分层与零 DOM**：`pnpm boundaries` + `tsc -p tsconfig.headless.json`
- **测试与双后端平价**：`pnpm test`（含布局性质测试、Canvas/SVG 文字平价测试、Vue 绑定测试）
- **API 守卫**：`pnpm api:check`（`@microsoft/api-extractor` 校验 `@auxer/flow` 核心公开 API 报告）
- **包发布体检**：`pnpm pkg:check`（`publint` + `@arethetypeswrong/cli` 校验打包 `.tgz` 的 `exports` 与 `.d.ts` 解析）
- **版本与发布**：Changesets 锁步版本管理（`@auxer/flow` + `@auxer/flow-vue`）+ GitHub Actions 自动发布与 npm `--provenance`
