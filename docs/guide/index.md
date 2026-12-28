# 快速开始

Auxer 采用 **标准双包 + 子路径导出（Subpath Exports）** 结构，按需引入所需能力。

## 安装

::: code-group

```bash [pnpm]
pnpm add @auxer/flow @auxer/flow-vue
```

```bash [npm]
npm install @auxer/flow @auxer/flow-vue
```

:::

如果只使用无头引擎（纯 TypeScript / Node / Web Worker / 自建渲染框架绑定），只需安装 `@auxer/flow`。

## 入口总览

| 入口                        | 职责                                                                              | 需要 DOM |
| --------------------------- | --------------------------------------------------------------------------------- | -------- |
| `@auxer/flow`               | 无头内核：`FlowStore`、`FlowController`、文档校验、注册表、空间索引、`buildFrame` | 否       |
| `@auxer/flow/layout`        | 自动布局引擎（Layered DAG）与 Web Worker 协议                                     | 否       |
| `@auxer/flow/renderer`      | `CanvasRenderer`、`SvgRenderer`、`FlowRenderer` 接口与主题                        | 是       |
| `@auxer/flow/state-machine` | 状态机规格适配器（`createStateMachine` / `applyStateMachine`）                    | 否       |
| `@auxer/flow/testing`       | 确定性示例与压测图生成器                                                          | 否       |
| `@auxer/flow-vue`           | Vue 3 组件（`FlowCanvas`、`FlowEditor`、`FlowToolbar` 等）、Composables 与国际化  | 是       |
| `@auxer/flow-vue/style.css` | Vue 组件样式表（支持 `--auxer-*` CSS 变量定制）                                   | 是       |

## 最小 Vue 3 示例

在应用入口引入一次样式：

```ts
import '@auxer/flow-vue/style.css'
```

在页面中直接使用 `<FlowCanvas>`（可独立运行，无需任何 Provider）：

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

需要工具栏、节点托盘、缩略图和帧统计 HUD 时，直接换成 `<FlowEditor>`：

```vue
<script setup lang="ts">
import { FlowStore } from '@auxer/flow'
import { FlowEditor, zhCN } from '@auxer/flow-vue'

const store = new FlowStore()
</script>

<template>
  <FlowEditor :store="store" :messages="zhCN" style="height: 100vh" />
</template>
```
