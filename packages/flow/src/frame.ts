import type { EdgeGeometry } from './geometry/edge'
import type { Overlay } from './interaction/controller'
import { visibleWorldRect } from './math/viewport'
import type { FlowStore, Hover } from './store'
import type { FlowNode, Size, Viewport } from './types'

const EMPTY_SET: ReadonlySet<string> = new Set()
/** Skip neighborhood focus dimming when the user marquee-selected a huge cluster of items. */
const MAX_FOCUS_SEEDS = 24

export interface FrameView {
  /** Canvas size in CSS pixels. */
  size: Size
  dpr: number
  overlay: Overlay
  /** Nodes currently being dragged or resized, allowing layered renderers to cache the static background. */
  draggingIds?: ReadonlySet<string>
  /** Highlight incident edges and neighbor nodes when hovering or selecting. Defaults to `true`. */
  focusNeighborhood?: boolean
  /** Whether resize handles should be drawn on a single selected node. Defaults to `true`. */
  showResizeHandles?: boolean
  /** Whether the user can interact with the frame. A static picture is announced as one image. Defaults to `true`. */
  interactive?: boolean
  /** What assistive technology announces for a static frame. Ignored when the frame is interactive. */
  ariaLabel?: string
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
  draggingIds: ReadonlySet<string>
  /** Ids of edges incident to `draggingIds`, split out for fast dynamic-layer rendering. */
  draggingEdgeIds: ReadonlySet<string>
  /** Nodes in the focused neighborhood (hovered/selected nodes plus their immediate neighbors). */
  focusedNodeIds: ReadonlySet<string>
  /** Edges in the focused neighborhood (including multi-source sibling branches sharing a `groupId`). */
  focusedEdgeIds: ReadonlySet<string>
  showResizeHandles: boolean
  interactive: boolean
  ariaLabel?: string
  sceneVersion: number
  viewportVersion: number
  selectionVersion: number
  hoverVersion: number
  stats: FrameStats
}

const collectFocus = (
  store: FlowStore,
  enabled: boolean
): { focusedNodeIds: ReadonlySet<string>; focusedEdgeIds: ReadonlySet<string> } => {
  if (!enabled) return { focusedNodeIds: EMPTY_SET, focusedEdgeIds: EMPTY_SET }

  const hover = store.hover
  const useHover = hover !== null && (hover.kind === 'node' || hover.kind === 'edge')
  const useSelection = store.selection.size > 0 && store.selection.size <= MAX_FOCUS_SEEDS
  if (!useHover && !useSelection) return { focusedNodeIds: EMPTY_SET, focusedEdgeIds: EMPTY_SET }

  const focusedNodeIds = new Set<string>()
  const focusedEdgeIds = new Set<string>()
  const focusedGroups = new Set<string>()

  const includeEdge = (edgeId: string) => {
    const edge = store.getEdge(edgeId)
    if (!edge) return
    focusedEdgeIds.add(edgeId)
    focusedNodeIds.add(edge.source.node)
    focusedNodeIds.add(edge.target.node)
    if (edge.groupId) focusedGroups.add(edge.groupId)
  }

  const includeNode = (nodeId: string) => {
    if (!store.nodes.has(nodeId)) return
    focusedNodeIds.add(nodeId)
    const incident = store.connectedEdgeIds(nodeId)
    if (!incident) return
    for (const edgeId of incident) includeEdge(edgeId)
  }

  if (useSelection) {
    for (const id of store.selection) {
      if (store.nodes.has(id)) includeNode(id)
      else if (store.edges.has(id)) includeEdge(id)
    }
  }
  if (useHover) {
    if (hover.kind === 'node') includeNode(hover.id)
    else if (hover.kind === 'edge') includeEdge(hover.id)
  }

  // Expand multi-source hyperedge branches that share a logical `groupId` in O(groupSize).
  if (focusedGroups.size > 0) {
    for (const groupId of focusedGroups) {
      const members = store.groupEdgeIds(groupId)
      if (!members) continue
      for (const edgeId of members) {
        const edge = store.getEdge(edgeId)
        if (!edge) continue
        focusedEdgeIds.add(edge.id)
        focusedNodeIds.add(edge.source.node)
        focusedNodeIds.add(edge.target.node)
      }
    }
  }

  if (focusedNodeIds.size === 0 && focusedEdgeIds.size === 0) {
    return { focusedNodeIds: EMPTY_SET, focusedEdgeIds: EMPTY_SET }
  }
  return { focusedNodeIds, focusedEdgeIds }
}

/** Cull everything outside the viewport. Pure, so it is cheap to test. */
export const buildFrame = (store: FlowStore, view: FrameView): FlowFrame => {
  const area = visibleWorldRect(store.viewport, view.size)

  const nodes = store.queryNodes(area)
  const edges = store.queryEdges(area)
  const draggingIds = view.draggingIds && view.draggingIds.size > 0 ? view.draggingIds : EMPTY_SET

  let draggingEdgeIds: ReadonlySet<string> = EMPTY_SET
  if (draggingIds.size > 0) {
    const dynamicEdges = new Set<string>()
    for (const nodeId of draggingIds) {
      const incident = store.connectedEdgeIds(nodeId)
      if (!incident) continue
      for (const edgeId of incident) dynamicEdges.add(edgeId)
    }
    if (dynamicEdges.size > 0) draggingEdgeIds = dynamicEdges
  }

  const { focusedNodeIds, focusedEdgeIds } = collectFocus(store, view.focusNeighborhood ?? true)

  return {
    viewport: store.viewport,
    size: view.size,
    dpr: view.dpr,
    nodes,
    edges,
    selection: store.selection,
    hover: store.hover,
    overlay: view.overlay,
    draggingIds,
    draggingEdgeIds,
    focusedNodeIds,
    focusedEdgeIds,
    showResizeHandles: view.showResizeHandles ?? true,
    interactive: view.interactive ?? true,
    ariaLabel: view.ariaLabel,
    sceneVersion: store.sceneVersion,
    viewportVersion: store.viewportVersion,
    selectionVersion: store.selectionVersion,
    hoverVersion: store.hoverVersion,
    stats: {
      totalNodes: store.nodes.size,
      visibleNodes: nodes.length,
      totalEdges: store.edges.size,
      visibleEdges: edges.length
    }
  }
}
