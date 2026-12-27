import {
  PORT_RADIUS,
  worldToScreen,
  type FlowFrame,
  type FlowNode,
  type NodeTypeRegistry,
  type Point,
  type Size,
  type NodeShape
} from '@auxer/core'

import { niceStep } from './grid'
import { defaultTheme, type CanvasTheme } from './theme'

/** Anything that can draw a frame. The canvas implementation is one; a WebGL one can follow. */
export interface FlowRenderer {
  resize(size: Size, dpr: number): void
  render(frame: FlowFrame): void
}

export interface CanvasRendererOptions {
  theme?: Partial<CanvasTheme>
  /** Node definitions, needed for the shape of each node type. */
  nodeTypes: NodeTypeRegistry
}

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif'
const LABEL_SIZE = 13
/** Labels are drawn once they are at least this many screen pixels tall. */
const MIN_LABEL_PIXELS = 6
/** Ports and arrowheads are skipped below this zoom level. */
const DETAIL_ZOOM = 0.45
const GRID_PIXELS = 20

/**
 * Canvas 2D renderer. It draws in world coordinates through a transform on the context, so line
 * widths and font sizes are divided by the zoom to stay constant on screen.
 */
export class CanvasRenderer implements FlowRenderer {
  readonly canvas: HTMLCanvasElement
  readonly #ctx: CanvasRenderingContext2D
  readonly #theme: CanvasTheme
  readonly #nodeTypes: NodeTypeRegistry
  #size: Size = { width: 0, height: 0 }
  #dpr = 1
  /** Nodes of one type, reused between frames to avoid allocating. */
  #groups = new Map<string, FlowNode[]>()

  constructor(canvas: HTMLCanvasElement, { theme, nodeTypes }: CanvasRendererOptions) {
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('CanvasRenderer: 2D context is not available')
    this.canvas = canvas
    this.#ctx = ctx
    this.#theme = {
      ...defaultTheme,
      ...theme,
      nodeFillByType: { ...defaultTheme.nodeFillByType, ...theme?.nodeFillByType }
    }
    this.#nodeTypes = nodeTypes
  }

  resize(size: Size, dpr: number): void {
    this.#size = size
    this.#dpr = dpr
    const width = Math.max(1, Math.round(size.width * dpr))
    const height = Math.max(1, Math.round(size.height * dpr))
    if (this.canvas.width !== width) this.canvas.width = width
    if (this.canvas.height !== height) this.canvas.height = height
  }

  render(frame: FlowFrame): void {
    if (
      frame.size.width !== this.#size.width ||
      frame.size.height !== this.#size.height ||
      frame.dpr !== this.#dpr
    ) {
      this.resize(frame.size, frame.dpr)
    }

    const ctx = this.#ctx
    const { zoom, x, y } = frame.viewport
    const scale = frame.dpr * zoom

    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = this.#theme.background
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)

    // From here on everything is expressed in world coordinates.
    ctx.setTransform(scale, 0, 0, scale, frame.dpr * x, frame.dpr * y)

    this.#drawGrid(ctx, frame)
    this.#drawEdges(ctx, frame)
    this.#drawNodes(ctx, frame)
    if (zoom >= DETAIL_ZOOM) this.#drawPorts(ctx, frame)

    // The overlay lives in screen coordinates.
    ctx.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0)
    this.#drawOverlay(ctx, frame)
  }

  #drawGrid(ctx: CanvasRenderingContext2D, frame: FlowFrame): void {
    const step = niceStep(GRID_PIXELS / frame.viewport.zoom)
    const world = {
      left: -frame.viewport.x / frame.viewport.zoom,
      top: -frame.viewport.y / frame.viewport.zoom,
      width: frame.size.width / frame.viewport.zoom,
      height: frame.size.height / frame.viewport.zoom
    }
    const firstX = Math.floor(world.left / step) * step
    const firstY = Math.floor(world.top / step) * step
    const right = world.left + world.width
    const bottom = world.top + world.height

    ctx.beginPath()
    for (let gridX = firstX; gridX <= right; gridX += step) {
      ctx.moveTo(gridX, world.top)
      ctx.lineTo(gridX, bottom)
    }
    for (let gridY = firstY; gridY <= bottom; gridY += step) {
      ctx.moveTo(world.left, gridY)
      ctx.lineTo(right, gridY)
    }
    ctx.lineWidth = 1 / frame.viewport.zoom
    ctx.strokeStyle = this.#theme.grid
    ctx.stroke()
  }

  #drawEdges(ctx: CanvasRenderingContext2D, frame: FlowFrame): void {
    const { zoom } = frame.viewport
    const theme = this.#theme

    // All idle edges share one stroke; the active ones are drawn again on top.
    ctx.beginPath()
    let hasActive = false
    for (const edge of frame.edges) {
      if (
        frame.selection.has(edge.id) ||
        (frame.hover?.kind === 'edge' && frame.hover.id === edge.id)
      ) {
        hasActive = true
        continue
      }
      this.#traceEdge(ctx, edge)
    }
    ctx.lineWidth = 1.5 / zoom
    ctx.strokeStyle = theme.edge
    ctx.stroke()

    if (!hasActive) return
    ctx.beginPath()
    for (const edge of frame.edges) {
      if (
        frame.selection.has(edge.id) ||
        (frame.hover?.kind === 'edge' && frame.hover.id === edge.id)
      )
        this.#traceEdge(ctx, edge)
    }
    ctx.lineWidth = 2 / zoom
    ctx.strokeStyle = theme.edgeActive
    ctx.stroke()
  }

  #traceEdge(ctx: CanvasRenderingContext2D, edge: FlowFrame['edges'][number]): void {
    ctx.moveTo(edge.start.x, edge.start.y)
    if (edge.kind === 'bezier' && edge.control1 && edge.control2) {
      ctx.bezierCurveTo(
        edge.control1.x,
        edge.control1.y,
        edge.control2.x,
        edge.control2.y,
        edge.end.x,
        edge.end.y
      )
    } else {
      for (let index = 1; index < edge.points.length; index++)
        ctx.lineTo(edge.points[index].x, edge.points[index].y)
    }
  }

  #drawNodes(ctx: CanvasRenderingContext2D, frame: FlowFrame): void {
    const { zoom } = frame.viewport
    const theme = this.#theme

    // Group by type so fill style is switched once per group instead of once per node.
    for (const nodes of this.#groups.values()) nodes.length = 0
    for (const node of frame.nodes) {
      let nodes = this.#groups.get(node.type)
      if (!nodes) this.#groups.set(node.type, (nodes = []))
      nodes.push(node)
    }

    for (const [type, nodes] of this.#groups) {
      if (nodes.length === 0) continue
      const shape = this.#nodeTypes.get(type)?.shape ?? 'rect'

      ctx.beginPath()
      for (const node of nodes) this.#traceShape(ctx, node, shape)
      ctx.fillStyle = theme.nodeFillByType[type] ?? theme.nodeFill
      ctx.fill()
      ctx.lineWidth = 1 / zoom
      ctx.strokeStyle = theme.nodeStroke
      ctx.stroke()
    }

    // Hover and selection outlines.
    const hovered = frame.hover?.kind === 'node' ? frame.hover.id : null
    ctx.beginPath()
    for (const node of frame.nodes)
      if (node.id === hovered) this.#traceShape(ctx, node, this.#shape(node))
    ctx.lineWidth = 1.5 / zoom
    ctx.strokeStyle = theme.nodeHover
    ctx.stroke()

    ctx.beginPath()
    let hasSelection = false
    for (const node of frame.nodes) {
      if (frame.selection.has(node.id)) {
        this.#traceShape(ctx, node, this.#shape(node))
        hasSelection = true
      }
    }
    if (hasSelection) {
      ctx.lineWidth = 2 / zoom
      ctx.strokeStyle = theme.selection
      ctx.stroke()
    }

    if (LABEL_SIZE * zoom < MIN_LABEL_PIXELS) return
    ctx.fillStyle = theme.label
    ctx.font = `500 ${LABEL_SIZE}px ${FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const node of frame.nodes) {
      ctx.fillText(
        node.label,
        node.position.x + node.width / 2,
        node.position.y + node.height / 2,
        node.width - 12
      )
    }
  }

  #shape(node: FlowNode): NodeShape {
    return this.#nodeTypes.get(node.type)?.shape ?? 'rect'
  }

  #traceShape(ctx: CanvasRenderingContext2D, node: FlowNode, shape: NodeShape): void {
    const x = node.position.x
    const y = node.position.y
    const { width, height } = node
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

  #drawPorts(ctx: CanvasRenderingContext2D, frame: FlowFrame): void {
    const theme = this.#theme
    const radius = PORT_RADIUS / frame.viewport.zoom
    const hover = frame.hover
    const hovered = !hover
      ? null
      : hover.kind === 'node'
        ? hover.id
        : hover.kind === 'port'
          ? hover.node
          : null

    ctx.beginPath()
    let any = false
    for (const node of frame.nodes) {
      if (node.id !== hovered && !frame.selection.has(node.id)) continue
      for (const port of this.#nodeTypes.get(node.type)?.ports ?? []) {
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

  #drawOverlay(ctx: CanvasRenderingContext2D, frame: FlowFrame): void {
    const theme = this.#theme

    if (frame.overlay.marquee) {
      const { x, y, width, height } = frame.overlay.marquee
      ctx.fillStyle = theme.marqueeFill
      ctx.fillRect(x, y, width, height)
      ctx.lineWidth = 1
      ctx.strokeStyle = theme.marquee
      ctx.strokeRect(x, y, width, height)
    }

    if (frame.overlay.connecting) {
      const from: Point = worldToScreen(frame.viewport, frame.overlay.connecting.from)
      const to: Point = worldToScreen(frame.viewport, frame.overlay.connecting.to)
      ctx.setLineDash([6, 4])
      ctx.lineWidth = 2
      ctx.strokeStyle = theme.selection
      ctx.beginPath()
      ctx.moveTo(from.x, from.y)
      ctx.lineTo(to.x, to.y)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.beginPath()
      ctx.arc(to.x, to.y, 4, 0, Math.PI * 2)
      ctx.fillStyle = theme.selection
      ctx.fill()
    }
  }
}
