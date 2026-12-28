import type { Point, PortDirection, Rect } from '../../types'

export interface PortAnchor {
  point: Point
  direction: PortDirection
}

export type PathKind = 'line' | 'bezier' | 'polyline'

export interface EdgeRouteContext {
  source: PortAnchor
  target: PortAnchor
  /** Centered sibling offset (e.g. -0.5, +0.5) for parallel/fan-out lane separation. */
  laneOffset: number
  /** Centered sibling offset for fan-in edges converging on the same target port. */
  targetLaneOffset?: number
  /** Nearby obstacle node rectangles (excluding source and target) for lightweight obstacle avoidance. */
  obstacles?: readonly Rect[]
  /** Corner rounding radius in world units for polyline routes. */
  cornerRadius: number
}

export interface EdgeRouteOutput {
  kind: PathKind
  control1: Point | null
  control2: Point | null
  points: Point[]
  labelPosition: Point
  endAngle: number
  cornerRadius: number
}

export type EdgeRouterFn = (context: EdgeRouteContext) => EdgeRouteOutput
