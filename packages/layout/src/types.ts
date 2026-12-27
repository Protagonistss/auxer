import type { Point, Size } from '@auxer/core'

export type LayoutDirection = 'LR' | 'TB'

export interface LayoutNodeInput {
  id: string
  width: number
  height: number
}

export interface LayoutEdgeInput {
  id: string
  source: string
  target: string
  /** Optional logical group id for multi-source edges converging to the same target. */
  groupId?: string
  /** Optional minimum space needed along the flow axis for this edge's label. */
  labelWidth?: number
  /** Optional label height used for feedback/junction label collision avoidance. */
  labelHeight?: number
}

export interface LayoutGraph {
  nodes: readonly LayoutNodeInput[]
  edges: readonly LayoutEdgeInput[]
}

export interface LayoutResult {
  direction: LayoutDirection
  /** Top-left world coordinates for each node. */
  positions: Map<string, Point>
  /** Explicit intermediate waypoints for edges that need custom routing (e.g. feedback arcs). */
  waypoints: Map<string, Point[]>
  /** Shared convergence junctions for multi-source edge groups (keyed by edge id). */
  junctions: Map<string, Point>
  /** Ids of edges identified as cycle/feedback edges. */
  feedbackEdges: Set<string>
  /** Ids of nodes unreachable from the chosen root set. */
  unreachable: string[]
  bounds: Size
}

export interface LayoutEngine<Options = Record<string, unknown>> {
  readonly name: string
  run(graph: LayoutGraph, options?: Options): LayoutResult
}
