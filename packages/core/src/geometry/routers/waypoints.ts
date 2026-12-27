import type { Point } from '../../types'
import { compactPoints, polylineMidpoint, tangentAtEnd } from './helpers'
import type { EdgeRouteOutput, PortAnchor } from './types'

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
    labelPosition: polylineMidpoint(points),
    endAngle: tangentAtEnd(points, start, end),
    cornerRadius
  }
}
