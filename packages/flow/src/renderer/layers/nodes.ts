import {
  PORT_RADIUS,
  RESIZE_HANDLE_SIZE,
  resizeHandlePoints,
  type Accent,
  type FlowFrame,
  type FlowNode,
  type NodeShape,
  type NodeTypeRegistry
} from '../../core'
import {
  BADGE_HEIGHT,
  BADGE_SIZE,
  FONT_FAMILY,
  MIN_LABEL_PIXELS,
  NODE_LABEL_SIZE,
  SIMPLE_SHAPE_ZOOM,
  ULTRA_LOW_ZOOM,
  estimateBadgeWidth
} from '../lod'
import type { CanvasTheme } from '../theme'

const traceShape = (
  ctx: CanvasRenderingContext2D,
  node: FlowNode,
  shape: NodeShape,
  simple: boolean
): void => {
  const x = node.position.x
  const y = node.position.y
  const { width, height } = node
  if (simple && shape !== 'diamond') {
    ctx.rect(x, y, width, height)
    return
  }

  const right = x + width
  const bottom = y + height
  const centerX = x + width / 2
  const centerY = y + height / 2

  switch (shape) {
    case 'diamond':
      ctx.moveTo(centerX, y)
      ctx.lineTo(right, centerY)
      ctx.lineTo(centerX, bottom)
      ctx.lineTo(x, centerY)
      ctx.closePath()
      return
    case 'circle':
      ctx.moveTo(centerX + Math.min(width, height) / 2, centerY)
      ctx.arc(centerX, centerY, Math.min(width, height) / 2, 0, Math.PI * 2)
      return
    default:
      ctx.roundRect(
        x,
        y,
        width,
        height,
        shape === 'pill' ? height / 2 : shape === 'rounded' ? 8 : 0
      )
  }
}

export const drawNodesLayer = (
  ctx: CanvasRenderingContext2D,
  nodes: readonly FlowNode[],
  zoom: number,
  exclude: ReadonlySet<string> | null,
  nodeTypes: NodeTypeRegistry,
  theme: CanvasTheme,
  groups: Map<string, FlowNode[]>
): void => {
  if (nodes.length === 0) return
  const simpleShapes = zoom < SIMPLE_SHAPE_ZOOM
  const drawStroke = zoom >= ULTRA_LOW_ZOOM

  for (const group of groups.values()) group.length = 0
  // A dash pattern or an accent color is per node, so such nodes leave the batch.
  const outlined: FlowNode[] = []
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index] as FlowNode
    if (exclude?.has(node.id)) continue
    if (node.appearance?.stroke === 'dashed' || node.appearance?.accent !== undefined) {
      outlined.push(node)
      continue
    }
    let group = groups.get(node.type)
    if (!group) groups.set(node.type, (group = []))
    group.push(node)
  }

  for (const [type, group] of groups) {
    if (group.length === 0) continue
    const shape = nodeTypes.get(type)?.shape ?? 'rect'

    ctx.beginPath()
    for (let index = 0; index < group.length; index++) {
      traceShape(ctx, group[index] as FlowNode, shape, simpleShapes)
    }
    ctx.fillStyle = theme.nodeFillByType[type] ?? theme.nodeFill
    ctx.fill()
    if (drawStroke) {
      ctx.lineWidth = 1 / zoom
      ctx.strokeStyle = theme.nodeStroke
      ctx.stroke()
    }
  }

  for (const node of outlined) {
    ctx.beginPath()
    traceShape(ctx, node, nodeTypes.get(node.type)?.shape ?? 'rect', simpleShapes)
    ctx.fillStyle = theme.nodeFillByType[node.type] ?? theme.nodeFill
    ctx.fill()
    if (!drawStroke) continue
    ctx.lineWidth = 1 / zoom
    ctx.strokeStyle = accentColor(node.appearance?.accent, theme) ?? theme.nodeStroke
    if (node.appearance?.stroke === 'dashed') ctx.setLineDash([4 / zoom, 3 / zoom])
    ctx.stroke()
    ctx.setLineDash([])
  }

  if (NODE_LABEL_SIZE * zoom < MIN_LABEL_PIXELS) return
  ctx.fillStyle = theme.label
  ctx.font = `500 ${NODE_LABEL_SIZE}px ${FONT_FAMILY}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index] as FlowNode
    if (exclude?.has(node.id)) continue
    ctx.fillText(
      node.label,
      node.position.x + node.width / 2,
      node.position.y + node.height / 2,
      node.width - 12
    )
    drawBadge(ctx, node, zoom, theme)
  }
}

const accentColor = (accent: Accent | undefined, theme: CanvasTheme): string | undefined =>
  accent === undefined ? undefined : theme.accent[accent]

/** A short annotation straddling the node's top-right corner, bordered and lettered in its accent. */
const drawBadge = (
  ctx: CanvasRenderingContext2D,
  node: FlowNode,
  zoom: number,
  theme: CanvasTheme
): void => {
  const text = node.appearance?.badge
  if (!text) return
  const width = estimateBadgeWidth(text)
  const right = node.position.x + node.width
  const top = node.position.y - BADGE_HEIGHT / 2
  const color = accentColor(node.appearance?.accent, theme) ?? theme.label

  // Runs inside the label loop, so it must not leak its fill, font or line width into the next label.
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(right - width, top, width, BADGE_HEIGHT, BADGE_HEIGHT / 2)
  ctx.fillStyle = theme.edgeLabelFill
  ctx.fill()
  ctx.lineWidth = 1 / zoom
  ctx.strokeStyle = color
  ctx.stroke()
  ctx.fillStyle = color
  ctx.font = `500 ${BADGE_SIZE}px ${FONT_FAMILY}`
  ctx.fillText(text, right - width / 2, top + BADGE_HEIGHT / 2)
  ctx.restore()
}

export const drawNodeHighlightsLayer = (
  ctx: CanvasRenderingContext2D,
  frame: FlowFrame,
  nodeTypes: NodeTypeRegistry,
  theme: CanvasTheme
): void => {
  const { zoom } = frame.viewport
  const simpleShapes = zoom < SIMPLE_SHAPE_ZOOM

  const hovered = frame.hover?.kind === 'node' ? frame.hover.id : null
  if (hovered !== null) {
    ctx.beginPath()
    let any = false
    for (let index = 0; index < frame.nodes.length; index++) {
      const node = frame.nodes[index] as FlowNode
      if (node.id === hovered) {
        traceShape(ctx, node, nodeTypes.get(node.type)?.shape ?? 'rect', simpleShapes)
        any = true
        break
      }
    }
    if (any) {
      ctx.lineWidth = 1.5 / zoom
      ctx.strokeStyle = theme.nodeHover
      ctx.stroke()
    }
  }

  if (frame.selection.size === 0) return
  ctx.beginPath()
  let hasSelection = false
  for (let index = 0; index < frame.nodes.length; index++) {
    const node = frame.nodes[index] as FlowNode
    if (frame.selection.has(node.id)) {
      traceShape(ctx, node, nodeTypes.get(node.type)?.shape ?? 'rect', simpleShapes)
      hasSelection = true
    }
  }
  if (hasSelection) {
    ctx.lineWidth = 2 / zoom
    ctx.strokeStyle = theme.selection
    ctx.stroke()
  }
}

export const drawPortsLayer = (
  ctx: CanvasRenderingContext2D,
  frame: FlowFrame,
  nodeTypes: NodeTypeRegistry,
  theme: CanvasTheme
): void => {
  const hover = frame.hover
  const hovered = !hover
    ? null
    : hover.kind === 'node'
      ? hover.id
      : hover.kind === 'port'
        ? hover.node
        : null
  if (hovered === null && frame.selection.size === 0) return

  const radius = PORT_RADIUS / frame.viewport.zoom
  ctx.beginPath()
  let any = false
  for (let index = 0; index < frame.nodes.length; index++) {
    const node = frame.nodes[index] as FlowNode
    if (node.id !== hovered && !frame.selection.has(node.id)) continue
    for (const port of node.ports ?? nodeTypes.get(node.type)?.ports ?? []) {
      const px = node.position.x + port.x * node.width
      const py = node.position.y + port.y * node.height
      ctx.moveTo(px + radius, py)
      ctx.arc(px, py, radius, 0, Math.PI * 2)
      any = true
    }
  }
  if (!any) return
  ctx.fillStyle = theme.port
  ctx.fill()
  ctx.lineWidth = 1.5 / frame.viewport.zoom
  ctx.strokeStyle = theme.portStroke
  ctx.stroke()
}

export const drawResizeHandlesLayer = (
  ctx: CanvasRenderingContext2D,
  frame: FlowFrame,
  theme: CanvasTheme
): void => {
  if (!frame.showResizeHandles || frame.selection.size !== 1) return

  let target: FlowNode | null = null
  for (let index = 0; index < frame.nodes.length; index++) {
    const node = frame.nodes[index] as FlowNode
    if (frame.selection.has(node.id)) {
      if (node.resizable !== false) target = node
      break
    }
  }
  if (!target) return

  const size = RESIZE_HANDLE_SIZE / frame.viewport.zoom
  const half = size / 2
  ctx.beginPath()
  for (const { point } of resizeHandlePoints(target)) {
    ctx.rect(point.x - half, point.y - half, size, size)
  }
  ctx.fillStyle = theme.handle
  ctx.fill()
  ctx.lineWidth = 1.5 / frame.viewport.zoom
  ctx.strokeStyle = theme.handleStroke
  ctx.stroke()
}
