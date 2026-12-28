import type { EdgeGeometry, FlowFrame, FlowNode, NodeTypeRegistry, Size } from '../core'
import { StaticLayerCache } from './cache'
import { drawEdgesLayer } from './layers/edges'
import { drawGridLayer } from './layers/grid'
import {
  drawNodeHighlightsLayer,
  drawNodesLayer,
  drawPortsLayer,
  drawResizeHandlesLayer
} from './layers/nodes'
import { drawOverlayLayer } from './layers/overlay'
import { DETAIL_ZOOM, edgeVisualStyle, FOCUS_DIM_ALPHA } from './lod'
import { resolveTheme, type CanvasTheme, type ThemeOverrides } from './theme'

/** Backend-agnostic renderer contract. Canvas 2D is built in; SVG or WebGL backends implement the same interface. */
export interface FlowRenderer {
  resize(size: Size, dpr: number): void
  render(frame: FlowFrame): void
  setTheme?(theme?: ThemeOverrides): void
  dispose(): void
}

export interface CanvasRendererOptions {
  theme?: ThemeOverrides
  /** Node definitions, needed for the shape and ports of each node type. */
  nodeTypes: NodeTypeRegistry
}

/**
 * Layered Canvas 2D renderer pipeline:
 * 1. Static cached scene (grid + idle edges & nodes) blitted via an offscreen canvas.
 * 2. Focus scrim dimming unrelated items when inspecting a node/edge neighborhood.
 * 3. Dynamic foreground (dragged subgraph or focused neighborhood with overpass edge casing).
 * 4. Selection / hover outlines and port handles.
 * 5. Screen-space gesture overlays (marquee rectangle & connection wire).
 */
export class CanvasRenderer implements FlowRenderer {
  readonly canvas: HTMLCanvasElement
  readonly #ctx: CanvasRenderingContext2D
  #theme: CanvasTheme
  readonly #nodeTypes: NodeTypeRegistry
  readonly #staticCache = new StaticLayerCache()

  #size: Size = { width: 0, height: 0 }
  #dpr = 1

  /** Reused scratch buffers to keep per-frame GC allocation near zero. */
  #groups = new Map<string, FlowNode[]>()
  #dynamicNodes: FlowNode[] = []
  #dynamicEdges: EdgeGeometry[] = []
  #activeEdges: EdgeGeometry[] = []

  constructor(canvas: HTMLCanvasElement, { theme, nodeTypes }: CanvasRendererOptions) {
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('CanvasRenderer: 2D context is not available')
    this.canvas = canvas
    this.#ctx = ctx
    this.#theme = resolveTheme(theme)
    this.#nodeTypes = nodeTypes
  }

  resize(size: Size, dpr: number): void {
    this.#size = size
    this.#dpr = dpr
    const width = Math.max(1, Math.round(size.width * dpr))
    const height = Math.max(1, Math.round(size.height * dpr))
    if (this.canvas.width !== width) this.canvas.width = width
    if (this.canvas.height !== height) this.canvas.height = height
    this.#staticCache.resize(width, height)
  }

  setTheme(theme?: ThemeOverrides): void {
    this.#theme = resolveTheme(theme)
    this.#staticCache.invalidate()
  }

  dispose(): void {
    this.#groups.clear()
    this.#dynamicNodes.length = 0
    this.#dynamicEdges.length = 0
    this.#activeEdges.length = 0
    this.#staticCache.dispose()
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
    const isDragging = frame.draggingIds.size > 0
    const hasFocus = !isDragging && frame.focusedEdgeIds.size > 0

    // Layer 0: Static scene (cached offscreen when available).
    if (this.#staticCache.available) {
      const staticCanvas = this.#staticCache.canvas as HTMLCanvasElement
      const staticCtx = this.#staticCache.ctx as CanvasRenderingContext2D
      if (!this.#staticCache.isValid(frame, isDragging)) {
        this.#drawStaticScene(
          staticCtx,
          staticCanvas.width,
          staticCanvas.height,
          frame,
          isDragging ? frame.draggingIds : null,
          isDragging ? frame.draggingEdgeIds : null
        )
        this.#staticCache.commit(frame, isDragging)
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.drawImage(staticCanvas, 0, 0)
    } else {
      this.#drawStaticScene(ctx, this.canvas.width, this.canvas.height, frame, null, null)
    }

    // Layer 1: Focus scrim.
    if (hasFocus) {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.globalAlpha = FOCUS_DIM_ALPHA
      ctx.fillStyle = this.#theme.background
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
      ctx.globalAlpha = 1
    }

    // Layer 2 & 3: World-space dynamic subgraph, highlights & ports.
    ctx.setTransform(scale, 0, 0, scale, frame.dpr * x, frame.dpr * y)
    if (this.#staticCache.available && isDragging) {
      this.#drawSubgraph(ctx, frame, frame.draggingIds, frame.draggingEdgeIds, 1.8)
    }
    if (hasFocus) {
      this.#drawSubgraph(ctx, frame, frame.focusedNodeIds, frame.focusedEdgeIds, 2.2)
    } else {
      this.#drawActiveEdges(ctx, frame)
    }
    drawNodeHighlightsLayer(ctx, frame, this.#nodeTypes, this.#theme)
    if (zoom >= DETAIL_ZOOM) {
      drawPortsLayer(ctx, frame, this.#nodeTypes, this.#theme)
      drawResizeHandlesLayer(ctx, frame, this.#theme)
    }

    // Layer 4: Screen-space overlays.
    const hasGuides = Boolean(frame.overlay.guides && frame.overlay.guides.length > 0)
    if (frame.overlay.marquee || frame.overlay.connecting || hasGuides) {
      ctx.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0)
      drawOverlayLayer(ctx, frame, this.#theme)
    }
  }

  #drawStaticScene(
    ctx: CanvasRenderingContext2D,
    pixelWidth: number,
    pixelHeight: number,
    frame: FlowFrame,
    excludeNodes: ReadonlySet<string> | null,
    excludeEdges: ReadonlySet<string> | null
  ): void {
    const { zoom, x, y } = frame.viewport
    const scale = frame.dpr * zoom

    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = this.#theme.background
    ctx.fillRect(0, 0, pixelWidth, pixelHeight)

    ctx.setTransform(scale, 0, 0, scale, frame.dpr * x, frame.dpr * y)
    drawGridLayer(ctx, frame, this.#theme)

    const { alpha, width } = edgeVisualStyle(zoom, frame.edges.length)
    drawEdgesLayer(ctx, frame.edges, {
      zoom,
      exclude: excludeEdges,
      strokeStyle: this.#theme.edge,
      screenLineWidth: width,
      alpha,
      casing: false,
      theme: this.#theme,
      honorAccent: true
    })
    drawNodesLayer(ctx, frame.nodes, zoom, excludeNodes, this.#nodeTypes, this.#theme, this.#groups)
  }

  #drawSubgraph(
    ctx: CanvasRenderingContext2D,
    frame: FlowFrame,
    nodeIds: ReadonlySet<string>,
    edgeIds: ReadonlySet<string>,
    edgeLineWidth: number
  ): void {
    const nodes = this.#dynamicNodes
    const edges = this.#dynamicEdges
    nodes.length = 0
    edges.length = 0

    for (let index = 0; index < frame.edges.length; index++) {
      const edge = frame.edges[index] as EdgeGeometry
      if (edgeIds.has(edge.id)) edges.push(edge)
    }
    for (let index = 0; index < frame.nodes.length; index++) {
      const node = frame.nodes[index] as FlowNode
      if (nodeIds.has(node.id)) nodes.push(node)
    }

    if (edges.length > 0) {
      drawEdgesLayer(ctx, edges, {
        zoom: frame.viewport.zoom,
        exclude: null,
        strokeStyle: this.#theme.edgeActive,
        screenLineWidth: edgeLineWidth,
        alpha: 1,
        casing: true,
        theme: this.#theme
      })
    }
    if (nodes.length > 0) {
      drawNodesLayer(
        ctx,
        nodes,
        frame.viewport.zoom,
        null,
        this.#nodeTypes,
        this.#theme,
        this.#groups
      )
    }
  }

  #drawActiveEdges(ctx: CanvasRenderingContext2D, frame: FlowFrame): void {
    const hoveredEdge = frame.hover?.kind === 'edge' ? frame.hover.id : null
    if (frame.selection.size === 0 && hoveredEdge === null) return

    const active = this.#activeEdges
    active.length = 0
    for (let index = 0; index < frame.edges.length; index++) {
      const edge = frame.edges[index] as EdgeGeometry
      if (edge.id === hoveredEdge || frame.selection.has(edge.id)) active.push(edge)
    }
    if (active.length === 0) return

    drawEdgesLayer(ctx, active, {
      zoom: frame.viewport.zoom,
      exclude: null,
      strokeStyle: this.#theme.edgeActive,
      screenLineWidth: 2,
      alpha: 1,
      casing: true,
      theme: this.#theme
    })
  }
}
