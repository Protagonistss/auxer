import { boundsOfPoints } from '../math/rect'
import type { Accent, EdgeRouter, Point, Rect } from '../types'
import {
  bezierRouter,
  defaultEdgeRouters,
  EdgeRouterRegistry,
  routeWaypoints,
  type PathKind,
  type PortAnchor
} from './routers'

export type {
  EdgeRouteContext,
  EdgeRouteOutput,
  EdgeRouterFn,
  PathKind,
  PortAnchor
} from './routers'

/**
 * Geometry of an edge in world coordinates. `points` is a polyline that follows the path closely
 * enough for hit testing and bounds; the renderer draws `kind`/`control1`/`control2` for exact curves.
 */
export interface EdgeGeometry {
  id: string
  kind: PathKind
  start: Point
  end: Point
  control1: Point | null
  control2: Point | null
  points: Point[]
  bounds: Rect
  /** Corner rounding radius in world units used when drawing polyline paths. */
  cornerRadius: number
  /** World point near the middle of the path (or at `junction`) where an edge label should sit. */
  labelPosition: Point
  /** Tangent angle in radians at `end`, pointing into the target port (for arrowheads). */
  endAngle: number
  /** Optional label copied from the edge for fast rendering without extra map lookups. */
  label?: string
  labelLines?: readonly string[]
  /** Shared convergence point for multi-source hyperedges. */
  junction?: Point
  groupId?: string
  /** Semantic color override copied from the edge for the renderers. */
  accent?: Accent
}

export interface ComputeEdgeOptions {
  waypoints?: readonly Point[]
  junction?: Point
  groupId?: string
  label?: string
  labelLines?: readonly string[]
  accent?: Accent
  /** Centered sibling offset (e.g. -0.5, +0.5) used to separate parallel or shared-port edges into distinct lanes. */
  laneOffset?: number
  /** Centered sibling offset for fan-in edges converging on the same target port. */
  targetLaneOffset?: number
  /** Nearby obstacle node rectangles (excluding source and target) for local obstacle avoidance. */
  obstacles?: readonly Rect[]
  cornerRadius?: number
  /** Optional router registry used to resolve `router` by name. Defaults to built-in routers. */
  routers?: EdgeRouterRegistry
}

const DEFAULT_CORNER_RADIUS = 10

/** Route an edge between two port anchors using the named router or explicit waypoints. */
export const computeEdgeGeometry = (
  id: string,
  router: EdgeRouter,
  source: PortAnchor,
  target: PortAnchor,
  options?: ComputeEdgeOptions
): EdgeGeometry => {
  const cornerRadius = options?.cornerRadius ?? DEFAULT_CORNER_RADIUS
  const explicitPoints =
    options?.waypoints && options.waypoints.length > 0
      ? options.junction
        ? [...options.waypoints, options.junction]
        : options.waypoints
      : options?.junction
        ? [options.junction]
        : undefined

  const route = explicitPoints
    ? routeWaypoints(source, target, explicitPoints, cornerRadius)
    : (options?.routers?.get(router) ?? defaultEdgeRouters[router] ?? bezierRouter)({
        source,
        target,
        laneOffset: options?.laneOffset ?? 0,
        targetLaneOffset: options?.targetLaneOffset ?? 0,
        obstacles: options?.obstacles,
        cornerRadius
      })

  const geometry: EdgeGeometry = {
    id,
    kind: route.kind,
    start: source.point,
    end: target.point,
    control1: route.control1,
    control2: route.control2,
    points: route.points,
    bounds: boundsOfPoints(route.points),
    cornerRadius: route.cornerRadius,
    labelPosition: options?.junction ? { ...options.junction } : route.labelPosition,
    endAngle: route.endAngle
  }
  if (options?.label !== undefined) geometry.label = options.label
  if (options?.labelLines !== undefined) geometry.labelLines = options.labelLines
  if (options?.junction !== undefined) geometry.junction = { ...options.junction }
  if (options?.groupId !== undefined) geometry.groupId = options.groupId
  if (options?.accent !== undefined) geometry.accent = options.accent
  return geometry
}
