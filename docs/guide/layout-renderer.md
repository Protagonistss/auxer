# 自动布局与双渲染器

## 自动布局（`@auxer/flow/layout`）

布局引擎基于纯数据图结构，支持同步调用与 Web Worker 异步执行。

### 同步排版

```ts
import { FlowStore } from '@auxer/flow'
import { layoutStore } from '@auxer/flow/layout'

const store = new FlowStore()
// ...添加节点与边...

const result = layoutStore(store, {
  options: {
    direction: 'LR',
    autoSwitchWidth: 960,
    rankGap: 72,
    nodeGap: 36
  }
})
```

核心能力：

- 最长路径分层排名，自动识别不可达节点并归组
- 双遍重心法（barycenter）减少边交叉
- DFS 回环检测，自动分配外侧回流通道并生成 `waypoints`
- 多源 `groupId` 超边收敛至共享 `junction` 汇合点
- 根据 `autoSwitchWidth` 在 `LR` 与 `TB` 方向之间自动切换

### Web Worker 异步排版

```ts
import { applyLayoutResult, createLayoutWorker, extractLayoutGraph } from '@auxer/flow/layout'

const client = createLayoutWorker(
  () => new Worker(new URL('./layout.worker.ts', import.meta.url), { type: 'module' })
)
const result = await client.run(extractLayoutGraph(store), { direction: 'TB' })
applyLayoutResult(store, result)
client.dispose()
```

在 `layout.worker.ts` 中仅需一行挂载处理器：

```ts
import { attachLayoutWorkerHandler } from '@auxer/flow/layout'

attachLayoutWorkerHandler(self)
```

---

## 双渲染后端（`@auxer/flow/renderer`）

`CanvasRenderer` 与 `SvgRenderer` 实现完全一致的 `FlowRenderer` 契约（`resize`、`render`、`setTheme`、`dispose`），接受同一份由 `buildFrame()` 裁剪后的 `FlowFrame`。

```ts
import { buildFrame } from '@auxer/flow'
import { CanvasRenderer, SvgRenderer } from '@auxer/flow/renderer'

// 高吞吐 Canvas 2D（离屏静态层缓存，适配万级节点）
const canvasRenderer = new CanvasRenderer(canvasEl, {
  nodeTypes: store.nodeTypes,
  theme: { accent: { primary: '#2563eb' } }
})

// 矢量 SVG（无障碍 ARIA 角色、清晰字体、键值 DOM 池化）
const svgRenderer = new SvgRenderer(svgEl, {
  nodeTypes: store.nodeTypes
})

// 主题热更新，无需销毁重建渲染器
svgRenderer.setTheme({ background: '#0f172a', label: '#f8fafc' })
```
