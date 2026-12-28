# 状态机适配器（`@auxer/flow/state-machine`）

业务系统通常以“状态集合 + 初始状态 + 流转规则”的数据结构维护状态机。`@auxer/flow/state-machine` 将这类声明式规格直接映射为排好版的 `FlowStore`，无需手写任何坐标。

## 使用示例

```ts
import { createStateMachine } from '@auxer/flow/state-machine'

const { store, layout, unreachable } = createStateMachine(
  {
    states: ['draft', 'review', 'approved', { value: 'archived', label: '已废弃' }],
    initial: 'draft',
    transitions: [
      { from: 'draft', to: 'review', action: '提交审核' },
      { from: 'review', to: 'approved', action: '通过', roles: ['manager'] },
      { from: 'review', to: 'draft', action: '驳回', roles: ['manager'], visibleOn: '内容不完整' },
      { from: ['review', 'approved'], to: 'archived', action: '归档', roles: ['admin'] }
    ]
  },
  {
    roles: { manager: '项目经理', admin: '管理员' },
    roleSeparator: '、',
    stateTypeLabel: '状态',
    badges: { initial: '初始', unreachable: '不可达' },
    containerWidth: 960
  }
)
```

## 映射规则

- **自适应方向**：给定 `containerWidth` 时，优先保持横向（`LR`）排版；当缩放比低于 85% 时自动切换为纵向（`TB`），并将对应方向的端口直接挂载到节点实例（`FlowNode.ports`），不污染全局 `NodeTypeRegistry`。
- **衍生语义标注**：
  - 初始状态自动获得 `accent: 'primary'` 与初始徽标。
  - 不可达状态自动归组到末尾，并标记 `stroke: 'dashed'`、`accent: 'warning'` 与不可达徽标。
  - 空动作（仅空白字符）的流转自动标记 `accent: 'danger'` 提示校验失败。
- **回环与多源汇合**：正向边走 `out -> in`，回流边自动走 `back -> back` 并沿外侧正交通道绕行；多源 `from: [...]` 自动共享 `groupId` 与汇合点 `junction`，悬停高亮联动整条流转。
- **已有 Store 复用**：若要原地替换已有画布的内容，调用 `applyStateMachine(store, spec, options)` 即可。
