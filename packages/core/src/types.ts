/** A point in canvas coordinates. "World" points belong to the diagram, "screen" points to the canvas element. */
export interface Point {
  x: number
  y: number
}

export interface Size {
  width: number
  height: number
}

/** An axis-aligned box in world coordinates. */
export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * The camera. A world point `p` lands at `p * zoom + (x, y)` on screen, so `(x, y)` is the screen
 * position of the world origin.
 */
export interface Viewport {
  x: number
  y: number
  zoom: number
}

export type PortDirection = 'up' | 'down' | 'left' | 'right'

/** A socket on the border of a node. `x`/`y` are relative (0..1), so they follow the node size. */
export interface PortDefinition {
  id: string
  x: number
  y: number
  direction: PortDirection
}

export type NodeShape = 'rect' | 'rounded' | 'pill' | 'diamond' | 'circle'

export interface NodeTypeDefinition {
  type: string
  label: string
  shape: NodeShape
  width: number
  height: number
  ports: readonly PortDefinition[]
}

export interface FlowNode {
  id: string
  type: string
  label: string
  /** Top-left corner in world coordinates. */
  position: Point
  width: number
  height: number
  /** Domain-specific payload kept alongside the node. */
  data?: Record<string, unknown>
  /** When `false`, the node cannot be dragged by user gestures. Defaults to `true`. */
  draggable?: boolean
  /** When `false`, the node cannot be selected by user gestures. Defaults to `true`. */
  selectable?: boolean
  /** When `false`, the node cannot be resized via corner/edge handles. Defaults to `true`. */
  resizable?: boolean
}

export interface EdgeEndpoint {
  node: string
  port: string
}

export type BuiltInEdgeRouter = 'bezier' | 'orthogonal' | 'straight' | 'bus'

/** Named edge router: any built-in router or a custom router registered in `EdgeRouterRegistry`. */
export type EdgeRouter = BuiltInEdgeRouter | (string & {})

export interface FlowEdge {
  id: string
  source: EdgeEndpoint
  target: EdgeEndpoint
  router: EdgeRouter
  /** Primary label rendered along the edge. */
  label?: string
  /** Optional secondary detail lines (e.g. role / guard condition in state diagrams). */
  labelLines?: readonly string[]
  /** Explicit intermediate points (e.g. from a layout engine for feedback arcs or orthogonal bends). */
  waypoints?: readonly Point[]
  /** Optional shared merge point for multi-source hyperedge / transition convergence. */
  junction?: Point
  /** Logical group id linking multi-source branches of the same transition for unified hover/focus. */
  groupId?: string
  /** Corner radius in world units for polyline/orthogonal/bus edges. Defaults to `10`. */
  cornerRadius?: number
  /** Domain-specific payload kept alongside the edge. */
  data?: Record<string, unknown>
}

export interface FlowDocument {
  version: 1
  nodes: FlowNode[]
  edges: FlowEdge[]
  viewport?: Viewport
}
