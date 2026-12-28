# 架构准则

Auxer 是**图表的文档格式 + 无头引擎 + 渲染契约**。框架绑定只做绑定，领域适配只做映射。

一个库能被多个产品当作标准，靠的不是功能多，而是三件事：契约稳定、边界清晰、可验证。本文是这三件事的参考文本；每条规则都注明了由什么强制执行，没有强制手段的规则会标为"目标"。

## 分层与依赖规则

| 层      | 位置                                                         | 允许依赖                                                  | 禁止                                       | 强制方式                                                                 |
| ------- | ------------------------------------------------------------ | --------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------ |
| L0 内核 | `packages/flow/src`，`layout/`、`renderer/`、`index.ts` 除外 | 零运行时依赖                                              | 接触 DOM；知道插件的存在                   | `tsconfig.headless.json`（`lib: ES2023 + WebWorker`）、`pnpm boundaries` |
| L1 插件 | `packages/flow/src/layout`、`packages/flow/src/renderer`     | 零运行时依赖；DOM 仅限 `renderer/`                        | 引用内核内部模块；互相引用                 | `pnpm boundaries`：内核只能经 `core.ts` barrel 访问                      |
| L2 绑定 | `packages/flow-vue`                                          | `vue`、`@auxer/flow`、`@atlaskit/pragmatic-drag-and-drop` | 任何 UI 组件库；第二家框架                 | `pnpm boundaries`                                                        |
| L3 适配 | `packages/flow/src/adapters`，或产品内                       | `@auxer/flow` 公开 API                                    | 把产品概念泄漏进内核；绕过 barrel 引用内核 | `pnpm boundaries`：只能经 `core.ts` 与 `layout/index.ts` 访问            |

`@atlaskit/pragmatic-drag-and-drop` 是托盘拖放的运行时依赖，目前 `FlowCanvas` 也会带上它。改成按需引入之后从绑定层的允许列表里移除。

## 契约

### 1. 文档：`FlowDocument` 是唯一的交换格式

- 纯 JSON、带 `version`。坐标可选：没有坐标时由 layout 派生——AI / MCP 写的规格就是这种情况。
- `version` 是兼容性的单位。`version: 1` 冻结后只增不改。
- 状态：格式已稳定。**目标**：`FlowStore.load()` 对坏文档（引用不存在的节点、端口、路由器）快速失败并说清楚，现在是无声接受。

### 2. 交互：两条正交的轴，不是一堆布尔

- `interaction: 'edit' | 'select' | 'none'`
- `viewport: 'fit' | 'free'`

| 场景             | interaction | viewport                        |
| ---------------- | ----------- | ------------------------------- |
| 阅读页里嵌一张图 | `select`    | `fit`（自适应容器，不劫持滚轮） |
| 小面板预览       | `select`    | `free`                          |
| 编辑器           | `edit`      | `free`                          |

状态：已有。`FlowCanvas` / `FlowEditor` 的 `interaction` 与 `viewport` props；内核对应 `ControllerOptions.readonly`（能否编辑）与 `ControllerOptions.pan`（能否平移）。

`fit` 下的内容不超过 100%：像 `max-width: 100%` 的图片，只缩不放。画布尺寸或节点集合变化时重新 fit，节点拖动不会。

### 3. 外观：语义与皮肤分离

- 节点携带 `type`（语义）和 `data`（领域负载）；`NodeTypeDefinition` 只有几何：`shape`、尺寸、端口。
- 派生的视觉线索是节点与边自己的属性，且是**封闭集**：`FlowNode.appearance { stroke: solid | dashed, accent?, badge? }`、`FlowEdge.accent?`。"初始"、"不可达"、"动作未填"这类状态是宿主算出来贴到节点上的，不是新的节点类型。
- `accent` 是语义 token（`primary | warning | danger`），由 `CanvasTheme.accent` 映射成颜色。文档只携带语义，不携带调色板。
- 两个渲染器必须渲染同一组语义（Canvas / SVG 平价）。不提供任意自绘，否则平价和标准都保不住。
- 颜色、字号全部走 token：画布部分是 `CanvasTheme`，HTML 部分是 CSS 变量，目前只有 `--flow-accent`。绑定层不内置任何 UI 库样式。

状态：已有。`appearance` / `accent` 进 store、历史与文档；Canvas 与 SVG 双后端实现；SVG 有结构测试。两个后端画出的文字一致性有测试。

### 4. 事件：绑定无关、命名固定

`selectChange`、`hoverChange`、`connect`、`editRequest`、`viewportChange`。Vue 和将来的 React 绑定同名。命令式句柄类型固定为 `FlowCanvasHandle`（`fitView`、`getController` …）。

状态：已有。`FlowCanvas` 发出全部五个事件；`connect` 由内核的 `ControllerHost.onConnect` 钩子驱动，与 `onEditRequest` 同模式。`FlowCanvasHandle` 已导出。

### 5. 无障碍：SVG 后端就是无障碍路径

- 阅读：`role="img"` + 摘要 aria-label，节点不具名。
- 可交互：`role="group"`，节点 `role="button"` 具名。
- 键盘：整张画布只有一个 Tab 停靠点；方向键在节点间按最近邻移动选中（多选不动），落到视野外时自动平移到可见；Enter 等同双击；Esc 清除。节点不是 DOM，所以 roving focus 以选中态实现，Canvas 与 SVG 两个后端行为一致。
- HTML 部分的按钮、分组、分隔线用原生元素和 ARIA 角色，不依赖组件库的无障碍实现。

状态：已有。`interaction='none'` 时 SVG 后端为 `role="img"` + 摘要（`ariaLabel` 可覆盖），其余为 `role="group"`；键盘导航在内核 `FlowController`，有测试。

## 质量保障

| 保障           | 做法                                                                                                                                | 状态 |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 分层规则       | `pnpm boundaries`，CI 必跑                                                                                                          | 已有 |
| 内核无 DOM     | `tsc -p tsconfig.headless.json`，CI 必跑                                                                                            | 已有 |
| 布局确定性     | 同一输入 → 同一输出；性质测试：节点不重叠、节点与 waypoints 都在 bounds 内（流程示例与状态机两个样本 × LR/TB）                      | 已有 |
| 双后端平价     | 同一 `FlowFrame`，Canvas 与 SVG 画出的全部文字一致（节点标签、边标签及明细行、徽标）                                                | 已有 |
| API 不被悄悄改 | api-extractor 的公开 API 报告 `api/*.api.md`；`pnpm api` 更新，CI 跑 `pnpm api:check` 比对                                          | 已有 |
| 版本           | `@auxer/*` 锁步发版，semver，从 0.1.0 起；`FlowDocument.version` 独立演进                                                           | 已有 |
| 分发           | npm 公开发布（MIT），ESM + 单文件 `.d.ts`（api-extractor 卷动）；包的 `exports` 默认指向 dist，仓库内经 `auxer:source` 条件消费源码 | 已有 |
| 发布           | GitHub Release 或手动触发 `publish.yml`，先过与 CI 相同的门禁，`workflow_dispatch` 默认 dry-run                                     | 已有 |

## 明确不做的

每一条都写明"直到什么发生才做"，防止为了做而做。

| 不做                       | 直到                                                  |
| -------------------------- | ----------------------------------------------------- |
| HTML 富节点层              | 有消费者需要在节点里放表单或图片                      |
| React 绑定                 | 出现 React 宿主                                       |
| JSON Schema / 运行时校验库 | 第二个产品要通过 MCP 写 `FlowDocument`                |
| changesets                 | 开始公开发布                                          |
| 自定义节点渲染器插件       | 封闭属性表达不了，且至少两个场景需要                  |
| 导出图片、协同编辑         | 有明确需求                                            |
| 第二个领域的包             | 该领域有真实消费者；两个领域出现重复代码时才抽 shared |

## 路线

按"解锁真实消费者"排序，而不是按功能。

- [x] **M0 卫生**：绑定层只 peer `vue`；`pnpm boundaries`；本文。
- [x] **M1 阅读者**：两条轴、自适应、滚轮不劫持、五个事件。
- [x] **M2 外观 + 无障碍**：`stroke` / `accent` / `badge` 双后端；阅读态摘要；键盘导航。
- [x] **M3 状态机适配**：`createStateMachine(spec)` / `applyStateMachine(store, spec)`，用工作台的真实规格形状（`states` / `initial` / `transitions{ from | from[], to, action, roles, visibleOn }`）验证，与现有状态图设计稿逐项对照。
- [x] **M4 发布**：API 报告、布局性质测试、双后端文字平价测试进 CI；发布工作流就位；首发由 GitHub Release 触发。
