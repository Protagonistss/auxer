# 核心引擎（`@auxer/flow`）

`@auxer/flow` 主入口保持 **零 DOM 依赖**，适合在浏览器、Web Worker 与 Node.js 中运行。

## `FlowStore`

`FlowStore` 是图表的唯一数据源，提供以下核心保障：

- **只读视图防线**：`store.nodes`、`store.edges`、`store.selection`、`store.viewport`、`store.hover` 均以只读方式暴露，所有写操作必须通过方法完成，防止索引、缓存与订阅状态失步。
- **文档快速失败校验**：`store.load(document)` 在修改现有状态前先通过 `validateDocument()` 检查版本号、重复 ID、未知节点类型以及悬空节点/端口引用，校验失败时原状态保持不变。
- **精确事务与 Undo/Redo**：支持显式 `begin()` / `commit()` / `cancel()` 与 `transaction(fn, { recordHistory })`；同一事务中对同一实体的多种混合变更均可精确回滚与重做，嵌套的 `recordHistory: false` 操作不会破坏外层事务。

```ts
import { FlowStore } from '@auxer/flow'

const store = new FlowStore()
const a = store.addNodeAt('step', { x: 180, y: 120 }, { label: '提交申请' })
const b = store.addNodeAt('step', { x: 460, y: 120 }, { label: '主管审批' })

store.transaction(() => {
  store.connect({ node: a.id, port: 'out' }, { node: b.id, port: 'in' }, 'orthogonal')
  store.updateNode(b.id, { appearance: { accent: 'primary', badge: '关键' } })
})

store.undo()
store.redo()
```

## 节点类型与节点级端口

`NodeTypeRegistry` 定义节点的默认几何（形状、宽高、端口），并支持 `subscribe()` 响应式通知：当注册表更新类型定义时，`FlowStore` 会自动使关联边几何缓存失效。

同时单个节点也可以通过 `FlowNode.ports` 覆盖默认端口，无需修改全局类型定义：

```ts
store.nodeTypes.define({
  type: 'service',
  label: 'Service',
  shape: 'rounded',
  width: 160,
  height: 56,
  ports: [
    { id: 'in', x: 0, y: 0.5, direction: 'left' },
    { id: 'out', x: 1, y: 0.5, direction: 'right' }
  ]
})
```

## 可插拔边路由（`EdgeRouterRegistry`）

内置 4 种路由器：`'bezier'`、`'orthogonal'`、`'bus'`、`'straight'`，也可向 `store.edgeRouters.register(name, fn)` 注册自定义路由函数。

## 交互控制器（`FlowController`）

`FlowController` 将纯对象形式的指针、滚轮、键盘事件转换为 Store 事务，支持：

- 节点拖动与智能对齐吸附（按 `Alt` 临时禁用）
- 8 方向节点缩放（`resizable` 控制）
- Shift 框选、端口拖线、双击 / `Enter` 触发编辑请求
- 剪贴板复制/粘贴/克隆（`FlowClipboard`）
- 触控板友好的 `wheelBehavior: 'zoom' | 'pan' | 'auto'`
- 键盘方向键最近邻导航与自动滚入视野
