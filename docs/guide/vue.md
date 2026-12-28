# Vue 3 绑定（`@auxer/flow-vue`）

`@auxer/flow-vue` 不依赖任何 UI 组件库或第三方拖放库，样式通过独立的 `@auxer/flow-vue/style.css` 导出。

## 两种使用方式

### 1. 独立使用 `<FlowCanvas>`

适用于嵌入文章、详情页、预览卡片或自建完整外框的场景：

```vue
<script setup lang="ts">
import { FlowStore } from '@auxer/flow'
import { FlowCanvas } from '@auxer/flow-vue'

const store = new FlowStore()
</script>

<template>
  <FlowCanvas
    :store="store"
    backend="svg"
    interaction="select"
    viewport="fit"
    wheel-behavior="auto"
    @select-change="(ids) => console.log(ids)"
    @connect="(edge) => console.log(edge)"
    @edit-request="(target) => console.log(target)"
  />
</template>
```

两条正交轴控制行为：

- `interaction`: `'edit'`（完整编辑）｜`'select'`（只读查看、选中与缩放）｜`'none'`（纯静态图，不响应输入）
- `viewport`: `'free'`（自由平移缩放）｜`'fit'`（自动适配容器、不超过 100%、不劫持页面滚轮）

### 2. 开箱即用的 `<FlowEditor>`

内置工具栏、节点托盘、画布、缩略图和 HUD，完整透传所有标准事件，并提供 `#toolbar`、`#palette`、`#minimap`、`#hud`、`#overlay` 插槽：

```vue
<script setup lang="ts">
import { FlowStore } from '@auxer/flow'
import { FlowEditor, zhCN } from '@auxer/flow-vue'

const store = new FlowStore()
</script>

<template>
  <FlowEditor :store="store" :messages="zhCN" style="height: 600px">
    <template #hud />
  </FlowEditor>
</template>
```

## 响应式 Composables

在自定义工具栏或属性面板中，可直接使用响应式 Composable（支持传入响应式 `Ref` / getter 并在切换 `store` 时自动重订）：

- `provideFlow(store, messages)` / `useFlow()` / `useFlowOptional()`
- `useFlowStore()` / `useFlowController()`
- `useViewport(store)` / `useSelection(store)` / `useHistory(store)` / `useCounts(store)`
- `useFlowVersion(store, types)` / `useFlowEffect(store, types, fn)`

## 样式与国际化

- 内置 `enUS`（默认）与 `zhCN`，可通过 `messages` prop 覆盖任意文案。
- 组件样式使用 CSS 自定义属性控制，宿主应用可直接覆写：

```css
:root {
  --auxer-accent: #18a058;
  --auxer-surface: #ffffff;
  --auxer-border: rgb(0 0 0 / 9%);
  --auxer-text: rgb(0 0 0 / 82%);
  --auxer-text-muted: rgb(0 0 0 / 45%);
}
```
