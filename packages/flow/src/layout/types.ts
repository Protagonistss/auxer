import type { Point, Size } from '../core'

export type LayoutDirection = 'LR' | 'TB'

/** Which side of the main flow body an outer corridor edge is routed along (`positive` = right in TB / bottom in LR; `negative` = left in TB / top in LR). */
export type CorridorSide = 'positive' | 'negative'

export interface LayoutNodeInput {
  id: string
  width: number
  height: number
}

export interface LayoutEdgeInput {
  id: string
  source: string
  target: string
  /** Optional multi-source convergence group id (e.g. state-machine transitions with `from: [...]`). */
  groupId?: string
  /** Estimated width of the edge label in world units, used to keep parallel lanes from colliding. */
  labelWidth?: number
  /** Estimated height of the edge label in world units. */
  labelHeight?: number
}

export interface LayoutGraph {
  nodes: readonly LayoutNodeInput[]
  edges: readonly LayoutEdgeInput[]
}

export interface LayoutResult {
  positions: Map<string, Point>
  /** Intermediate polyline waypoints for routed edges (feedback loops, skip edges and multi-source branches). */
  waypoints: Map<string, Point[]>
  /** Shared merge point for multi-source `groupId` hyperedges. */
  junctions: Map<string, Point>
  /** Ids of edges detected as feedback/cycle edges. */
  feedbackEdges: Set<string>
  /** Ids of forward edges that skip one or more intermediate ranks and were routed through an outer corridor. */
  skipEdges: Set<string>
  /** Corridor side assigned to each outer-routed edge (feedback, skip or outer multi-source). */
  corridorSides: Map<string, CorridorSide>
  /** Node ids not reachable from the starting roots. */
  unreachable: string[]
  direction: LayoutDirection
  bounds: Size
}

export interface LayoutEngine<Options = Record<string, unknown>> {
  readonly name: string
  run(graph: LayoutGraph, options?: Options): LayoutResult
}
