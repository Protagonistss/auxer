import type { EdgeGeometry } from './geometry/edge'
import type { Overlay } from './interaction/controller'
import { rectsIntersect } from './math/rect'
import { visibleWorldRect } from './math/viewport'
import type { FlowStore, Hover } from './store'
import type { FlowNode, Size, Viewport } from './types'

export interface FrameView {
  /** Canvas size in CSS pixels. */
  size: Size
  dpr: number
  overlay: Overlay
}

export interface FrameStats {
  totalNodes: number
  visibleNodes: number
  totalEdges: number
  visibleEdges: number
}

/** Everything a renderer needs for one frame, already reduced to what the viewport shows. */
export interface FlowFrame {
  viewport: Viewport
  size: Size
  dpr: number
  nodes: FlowNode[]
  edges: EdgeGeometry[]
  selection: ReadonlySet<string>
  hover: Hover
  overlay: Overlay
  stats: FrameStats
}

/** Cull everything outside the viewport. Pure, so it is cheap to test. */
export const buildFrame = (store: FlowStore, view: FrameView): FlowFrame => {
  const area = visibleWorldRect(store.viewport, view.size)

  const nodes = store.queryNodes(area)
  const edges: EdgeGeometry[] = []
  for (const id of store.edges.keys()) {
    const geometry = store.edgeGeometry(id)
    if (geometry && rectsIntersect(geometry.bounds, area)) edges.push(geometry)
  }

  return {
    viewport: store.viewport,
    size: view.size,
    dpr: view.dpr,
    nodes,
    edges,
    selection: store.selection,
    hover: store.hover,
    overlay: view.overlay,
    stats: {
      totalNodes: store.nodes.size,
      visibleNodes: nodes.length,
      totalEdges: store.edges.size,
      visibleEdges: edges.length
    }
  }
}
