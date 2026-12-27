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
}

export interface EdgeEndpoint {
  node: string
  port: string
}

export type EdgeRouter = 'bezier' | 'orthogonal' | 'straight'

export interface FlowEdge {
  id: string
  source: EdgeEndpoint
  target: EdgeEndpoint
  router: EdgeRouter
}

export interface FlowDocument {
  version: 1
  nodes: FlowNode[]
  edges: FlowEdge[]
  viewport?: Viewport
}
