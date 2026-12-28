---
layout: home

hero:
  name: Auxer
  text: 无头流程图引擎
  tagline: 零 DOM 核心、标准子路径分包、Canvas 2D / SVG 双渲染器、Worker 自动布局与轻量 Vue 3 绑定
  image:
    src: /logo.svg
    alt: Auxer
  actions:
    - theme: brand
      text: 快速开始
      link: /guide/
    - theme: alt
      text: 架构准则
      link: /design/architecture
    - theme: alt
      text: GitHub
      link: https://github.com/Protagonistss/auxer

features:
  - title: 零 DOM 无头内核
    details: '@auxer/flow 核心不依赖浏览器或 UI 框架，可直接运行于 Web Worker 与 Node.js，内置强校验文档模型、精确事务与 Undo/Redo。'
  - title: 干净的子路径分包
    details: 通过标准 package exports 将内核、自动布局、双渲染器与状态机适配器彻底隔离，按需引入，零无关代码泄漏。
  - title: Canvas 2D & SVG 双后端
    details: Canvas 2D 离屏缓存支持万级节点流畅交互；SVG 后端支持矢量文字与完整 ARIA 无障碍访问；两者支持 theme 热更新。
  - title: Worker 友好的自动布局
    details: 内置分层 DAG 与状态机排版引擎，支持反馈回路、多源汇合点、标签避让与容器宽度自适应 LR/TB 切换。
  - title: 轻量 Vue 3 绑定
    details: '@auxer/flow-vue 零 UI 组件库、零重型拖放依赖；FlowCanvas 可独立挂载，FlowEditor 完整透传事件、插槽、国际化与 CSS 变量。'
  - title: 面向标准发布的质量门禁
    details: 全套 oxlint / oxfmt / 分层边界检查 / headless 类型校验 / publint + attw 包体检，确保每个发布版本可靠可用。
---

<ClientOnly>
  <FlowHeroDemo />
</ClientOnly>
