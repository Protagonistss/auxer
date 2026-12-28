/** Localizable UI copy for `@auxer/flow-vue` chrome components. */
export interface FlowMessages {
  toolbar: {
    toolsGroup: string
    select: string
    hand: string
    historyGroup: string
    undo: string
    redo: string
    zoomGroup: string
    zoomOut: string
    zoomIn: string
    editGroup: string
    duplicate: string
    delete: string
    counts: (nodes: number, edges: number) => string
  }
  palette: {
    title: string
    empty: string
    addNode: (label: string) => string
  }
  hud: {
    fps: string
    idle: string
    frameTime: string
    nodes: string
    edges: string
    zoom: string
    hint: string
  }
  canvas: {
    ariaLabel: string
    summary: (nodes: number, edges: number) => string
  }
  minimap: {
    ariaLabel: string
  }
}

export type PartialFlowMessages = {
  [K in keyof FlowMessages]?: Partial<FlowMessages[K]>
}

export const enUS: FlowMessages = {
  toolbar: {
    toolsGroup: 'Tools',
    select: 'Select',
    hand: 'Hand',
    historyGroup: 'History',
    undo: 'Undo',
    redo: 'Redo',
    zoomGroup: 'Zoom',
    zoomOut: 'Zoom out',
    zoomIn: 'Zoom in',
    editGroup: 'Edit',
    duplicate: 'Duplicate',
    delete: 'Delete',
    counts: (nodes, edges) => `${nodes} nodes · ${edges} edges`
  },
  palette: {
    title: 'Nodes',
    empty: 'No node types available',
    addNode: (label) => `Add ${label}`
  },
  hud: {
    fps: 'FPS',
    idle: 'Idle',
    frameTime: 'Frame',
    nodes: 'Nodes',
    edges: 'Edges',
    zoom: 'Zoom',
    hint: 'Drag to pan · Wheel to zoom · Double-click to rename · Drag corners to resize · Alt to disable snap · Shift to marquee · Ctrl+C/V/D · Ctrl+Z'
  },
  canvas: {
    ariaLabel: 'Flow chart canvas',
    summary: (nodes, edges) => `Flow chart: ${nodes} nodes, ${edges} edges`
  },
  minimap: {
    ariaLabel: 'Diagram minimap'
  }
}

export const zhCN: FlowMessages = {
  toolbar: {
    toolsGroup: '工具',
    select: '选择',
    hand: '抓手',
    historyGroup: '历史',
    undo: '撤销',
    redo: '重做',
    zoomGroup: '缩放',
    zoomOut: '缩小',
    zoomIn: '放大',
    editGroup: '编辑',
    duplicate: '克隆',
    delete: '删除',
    counts: (nodes, edges) => `${nodes} 节点 · ${edges} 边`
  },
  palette: {
    title: '节点',
    empty: '没有可用的节点类型',
    addNode: (label) => `添加${label}`
  },
  hud: {
    fps: 'FPS',
    idle: '空闲',
    frameTime: '帧耗时',
    nodes: '节点',
    edges: '边',
    zoom: '缩放',
    hint: '拖背景平移 · 滚轮缩放 · 双击改名 · 拖角缩放 · Alt 禁吸附 · Shift 框选 · Ctrl+C/V/D · Ctrl+Z'
  },
  canvas: {
    ariaLabel: '流程图画布',
    summary: (nodes, edges) => `流程图：${nodes} 个节点，${edges} 条边`
  },
  minimap: {
    ariaLabel: '画布缩略图'
  }
}

export const resolveMessages = (overrides?: PartialFlowMessages): FlowMessages => {
  if (!overrides) return enUS
  return {
    toolbar: { ...enUS.toolbar, ...overrides.toolbar },
    palette: { ...enUS.palette, ...overrides.palette },
    hud: { ...enUS.hud, ...overrides.hud },
    canvas: { ...enUS.canvas, ...overrides.canvas },
    minimap: { ...enUS.minimap, ...overrides.minimap }
  }
}
