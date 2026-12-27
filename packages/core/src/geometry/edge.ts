import { boundsOfPoints } from '../math/rect'
import type { EdgeRouter, Point, PortDirection, Rect } from '../types'

export interface PortAnchor {
  point: Point
  direction: PortDirection
}

export type PathKind = 'line' | 'bezier' | 'polyline'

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
}

const DIRECTIONS: Record<PortDirection, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 }
}

const BEZIER_SEGMENTS = 16

/** Distance in world units at which an orthogonal edge lines up with its target port. */
const APPROACH = 24

const cubicAt = (p0: number, p1: number, p2: number, p3: number, t: number): number => {
  const mt = 1 - t
  return mt * mt * mt * p0 + 3 * mt * mt * t * p1 + 3 * mt * t * t * p2 + t * t * t * p3
}

const finish = (
  id: string,
  kind: PathKind,
  start: Point,
  end: Point,
  control1: Point | null,
  control2: Point | null,
  points: Point[]
): EdgeGeometry => ({
  id,
  kind,
  start,
  end,
  control1,
  control2,
  points,
  bounds: boundsOfPoints(points)
})

/** Route an edge between two port anchors. */
export const computeEdgeGeometry = (
  id: string,
  router: EdgeRouter,
  source: PortAnchor,
  target: PortAnchor
): EdgeGeometry => {
  const start = source.point
  const end = target.point

  if (router === 'straight') {
    return finish(id, 'line', start, end, null, null, [start, end])
  }

  const distance = Math.max(Math.abs(end.x - start.x), Math.abs(end.y - start.y))
  const lead = Math.min(240, Math.max(24, distance / 2))

  if (router === 'orthogonal') {
    // Leave the source by half the distance and approach the target by a small fixed amount, so the
    // path never overshoots the target by much.
    const out = {
      x: start.x + DIRECTIONS[source.direction].x * lead,
      y: start.y + DIRECTIONS[source.direction].y * lead
    }
    const leadIn = {
      x: end.x + DIRECTIONS[target.direction].x * APPROACH,
      y: end.y + DIRECTIONS[target.direction].y * APPROACH
    }
    const middle: Point[] = []
    if (out.x !== leadIn.x && out.y !== leadIn.y) {
      // Leave vertically when the source points up or down, otherwise leave horizontally.
      const verticalFirst = source.direction === 'up' || source.direction === 'down'
      middle.push(verticalFirst ? { x: out.x, y: leadIn.y } : { x: leadIn.x, y: out.y })
    }
    return finish(id, 'polyline', start, end, null, null, [start, out, ...middle, leadIn, end])
  }

  const control1 = {
    x: start.x + DIRECTIONS[source.direction].x * lead,
    y: start.y + DIRECTIONS[source.direction].y * lead
  }
  const control2 = {
    x: end.x + DIRECTIONS[target.direction].x * lead,
    y: end.y + DIRECTIONS[target.direction].y * lead
  }
  const points: Point[] = []
  for (let index = 0; index <= BEZIER_SEGMENTS; index++) {
    const t = index / BEZIER_SEGMENTS
    points.push({
      x: cubicAt(start.x, control1.x, control2.x, end.x, t),
      y: cubicAt(start.y, control1.y, control2.y, end.y, t)
    })
  }
  return finish(id, 'bezier', start, end, control1, control2, points)
}
