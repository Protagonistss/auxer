import type { Point } from '../../types'
import { compactPoints, polylineMidpoint, tangentAtEnd } from './helpers'
import type { EdgeRouteOutput, PortAnchor } from './types'

/**
 * Place the label at the midpoint of the longest interior corridor segment when available so
 * corridor labels sit cleanly centered along the main run rather than sliding onto corner stubs.
 */
const longestSegmentMidpoint = (points: readonly Point[]): Point => {
  if (points.length <= 2) return polylineMidpoint(points)
  const startIdx = points.length >= 4 ? 1 : 0
  const endIdx = points.length >= 4 ? points.length - 2 : points.length - 1

  let bestLen = -1
  let bestMid: Point = polylineMidpoint(points)
  for (let index = startIdx; index < endIdx; index++) {
    const a = points[index] as Point
    const b = points[index + 1] as Point
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    if (len > bestLen) {
      bestLen = len
      bestMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    }
  }
  return bestMid
}

export const routeWaypoints = (
  source: PortAnchor,
  target: PortAnchor,
  waypoints: readonly Point[],
  cornerRadius: number
): EdgeRouteOutput => {
  const start = source.point
  const end = target.point
  const points = compactPoints([start, ...waypoints, end])
  return {
    kind: 'polyline',
    control1: null,
    control2: null,
    points,
    labelPosition: longestSegmentMidpoint(points),
    endAngle: tangentAtEnd(points, start, end),
    cornerRadius
  }
}
