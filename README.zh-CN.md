<p align="center">
  <img src="./docs/public/logo.svg" width="88" height="88" alt="Auxer" />
</p>

<h1 align="center">Auxer</h1>

<p align="center">
  面向 Web 的框架无关流程图引擎 —— 零 DOM 无头核心、自动布局、Canvas 2D / SVG 双渲染器与轻量 Vue 3 绑定。
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@auxer/flow"><img src="https://img.shields.io/npm/v/@auxer/flow?label=%40auxer%2Fflow&color=18a058&style=flat-square" alt="@auxer/flow version" /></a>
  <a href="https://www.npmjs.com/package/@auxer/flow-vue"><img src="https://img.shields.io/npm/v/@auxer/flow-vue?label=%40auxer%2Fflow-vue&color=18a058&style=flat-square" alt="@auxer/flow-vue version" /></a>
  <a href="https://github.com/Protagonistss/auxer/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Protagonistss/auxer/ci.yml?branch=main&label=CI&style=flat-square" alt="CI" /></a>
  <a href="https://github.com/Protagonistss/auxer/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/@auxer/flow?style=flat-square" alt="MIT License" /></a>
</p>

<p align="center">
  <a href="https://auxer.netlify.app/">在线文档与交互演示</a>
  &nbsp;·&nbsp;
  <a href="https://auxer.netlify.app/guide/">快速开始</a>
  &nbsp;·&nbsp;
  <a href="./docs/design/architecture.md">架构准则</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/Protagonistss/auxer/releases">发布记录</a>
</p>

<p align="center">
  <a href="./README.md">English</a> &nbsp;|&nbsp; <strong>简体中文</strong>
</p>

---

## 核心特性

- **零 DOM 无头内核** — 可直接运行于浏览器、Web Worker 与 Node.js；内置只读状态视图、快速失败的文档校验、精确事务与 Undo/Redo，以及 O(1) 增量空间哈希索引。
- **标准子路径分包** — 通过 `package.json#exports` 将核心、自动布局、双渲染器与领域适配器清晰隔离，按需引入、零无关代码泄漏。
- **Canvas 2D & SVG 双后端平价** — **Canvas 2D** 离屏静态层缓存支持万级节点流畅交互；**SVG** 后端支持清晰矢量排版、完整 ARIA 无障碍与键值 DOM 池化；两者均支持 `setTheme()` 热更新。
- **Worker 友好的自动布局** — 内置分层 DAG 与状态机排版引擎，支持反馈回路通道、多源边汇合点（`junction`）与按容器宽度自动切换 `LR`/`TB` 方向。
- **轻量 Vue 3 绑定** — 零 UI 组件库依赖、零第三方拖放运行时依赖；`<FlowCanvas>` 可独立挂载，`<FlowEditor>` 完整透传事件与插槽，内置 `enUS` / `zhCN` 国际化与 `--auxer-*` CSS 变量。
- **标准化发布质量门禁** — 全套 `oxlint`、`oxfmt`、分层导入边界检查、无 DOM `tsconfig.headless.json` 校验、`publint --strict` 与 `@arethetypeswrong/cli`（`node16` + `bundler`）包体检。

## 包与子路径入口

| 入口                                     | 说明                                                                                                                   | 需要 DOM |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | :------: |
| [`@auxer/flow`](./packages/flow)         | 无头内核：`FlowStore`、`validateDocument`、`FlowController`、注册表、空间索引、`buildFrame`                            |    否    |
| `@auxer/flow/layout`                     | 分层 DAG 自动布局引擎与强类型 Web Worker 运行器                                                                        |    否    |
| `@auxer/flow/renderer`                   | `FlowRenderer` 契约、`CanvasRenderer`、`SvgRenderer` 与主题系统                                                        |    是    |
| `@auxer/flow/state-machine`              | 声明式状态机适配器（`createStateMachine` / `applyStateMachine`）                                                       |    否    |
| `@auxer/flow/testing`                    | 确定性示例与压测图生成器                                                                                               |    否    |
| [`@auxer/flow-vue`](./packages/flow-vue) | Vue 3 组件（`FlowCanvas`、`FlowEditor`、`FlowToolbar`、`FlowMinimap`、`FlowHud`、`NodePalette`）、Composables 与国际化 |    是    |
| `@auxer/flow-vue/style.css`              | 组件样式表，支持通过 `--auxer-*` CSS 变量定制                                                                          |    是    |

## 快速开始

### 安装

```bash
pnpm add @auxer/flow @auxer/flow-vue
```

### Vue 3 使用

在应用入口引入一次样式：

```ts
import '@auxer/flow-vue/style.css'
```

可直接使用独立的 `<FlowCanvas>`（无需任何 Provider），或使用内置工具栏/托盘/缩略图的 `<FlowEditor>`：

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

### 一行生成状态机图

```ts
import { createStateMachine } from '@auxer/flow/state-machine'

const { store, layout, unreachable } = createStateMachine(
  {
    states: ['草稿', '待确认', '已确认', { value: 'archived', label: '已废弃' }],
    initial: '草稿',
    transitions: [
      { from: '草稿', to: '待确认', action: '提交' },
      { from: '待确认', to: '已确认', action: '通过', roles: ['manager'] },
      { from: ['待确认', '已确认'], to: 'archived', action: '归档' }
    ]
  },
  {
    roles: { manager: '项目经理' },
    roleSeparator: '、',
    badges: { initial: '初始', unreachable: '不可达' },
    containerWidth: 960
  }
)
```

## 架构分层

```text
@auxer/flow                 L0  无头内核（零 DOM、零依赖）
├── /layout                 L1  纯布局引擎 + Web Worker 协议
├── /renderer               L1  Canvas 2D & SVG 渲染器（仅 DOM）
└── /state-machine          L3  可选领域适配器

@auxer/flow-vue             L2  Vue 3 绑定（peer: vue ^3.4.0）
└── /style.css                  独立 CSS 变量与组件样式
```

分层边界由 CI 中的 `pnpm boundaries` 与 `tsconfig.headless.json` 强制校验。完整架构契约请阅读 [docs/design/architecture.md](./docs/design/architecture.md)。

## 本地开发

环境要求：**Node `^20.19.0 || >=22.12.0`** 与 **pnpm 12**。

```bash
pnpm install
pnpm play        # 交互式 Playground (http://localhost:3200)
pnpm docs:dev    # VitePress 文档站 (http://localhost:3100)
```

| 命令                              | 说明                                                     |
| --------------------------------- | -------------------------------------------------------- |
| `pnpm build`                      | 构建 `@auxer/*` 包并产出最终 ESM、CSS 与 `.d.ts`         |
| `pnpm typecheck`                  | 全工作区类型检查（含无 DOM headless 校验）               |
| `pnpm lint` / `pnpm format:check` | 代码检查（`oxlint`）与格式校验（`oxfmt`）                |
| `pnpm boundaries`                 | 强制校验 L0/L1/L2/L3 分层依赖规则                        |
| `pnpm test` / `pnpm coverage`     | 运行 Vitest 单元、布局性质、双后端平价与组件测试         |
| `pnpm pkg:check`                  | 对真实打包 `.tgz` 执行 `publint --strict` 与 `attw` 体检 |
| `pnpm changeset`                  | 记录锁步发版变更集                                       |

## 开源协议

[MIT](./LICENSE) © [Protagonistss](https://github.com/Protagonistss)
