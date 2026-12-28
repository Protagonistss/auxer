import type { Point } from '../../types'
import { isVerticalDirection, PORT_DIRECTIONS, tangentAtEnd } from './helpers'
import type { EdgeRouterFn } from './types'

const BEZIER_SEGMENTS = 16
const FAN_OFFSET = 26

const cubicAt = (p0: number, p1: number, p2: number, p3: number, t: number): number => {
  const mt = 1 - t
  return mt * mt * mt * p0 + 3 * mt * mt * t * p1 + 3 * mt * t * t * p2 + t * t * t * p3
}

/** Smooth cubic bezier with spatially ordered fan-out and fan-in separation at both ends. */
export const bezierRouter: EdgeRouterFn = ({
  source,
  target,
  laneOffset,
  targetLaneOffset = 0
}) => {
  const start = source.point
  const end = target.point
  const distance = Math.max(Math.abs(end.x - start.x), Math.abs(end.y - start.y))
  const lead = Math.min(240, Math.max(24, distance / 2))
  const srcFan = laneOffset * FAN_OFFSET
  const tgtFan = targetLaneOffset * FAN_OFFSET
  const srcVertical = isVerticalDirection(source.direction)
  const tgtVertical = isVerticalDirection(target.direction)

  const control1: Point = {
    x: start.x + PORT_DIRECTIONS[source.direction].x * lead + (srcVertical ? srcFan : 0),
    y: start.y + PORT_DIRECTIONS[source.direction].y * lead + (srcVertical ? 0 : srcFan)
  }
  const control2: Point = {
    x: end.x + PORT_DIRECTIONS[target.direction].x * lead + (tgtVertical ? tgtFan : 0),
    y: end.y + PORT_DIRECTIONS[target.direction].y * lead + (tgtVertical ? 0 : tgtFan)
  }

  const points: Point[] = []
  for (let index = 0; index <= BEZIER_SEGMENTS; index++) {
    const t = index / BEZIER_SEGMENTS
    points.push({
      x: cubicAt(start.x, control1.x, control2.x, end.x, t),
      y: cubicAt(start.y, control1.y, control2.y, end.y, t)
    })
  }

  const endAngle =
    control2.x !== end.x || control2.y !== end.y
      ? Math.atan2(end.y - control2.y, end.x - control2.x)
      : tangentAtEnd(points, start, end)

  return {
    kind: 'bezier',
    control1,
    control2,
    points,
    labelPosition: points[BEZIER_SEGMENTS / 2] as Point,
    endAngle,
    cornerRadius: 0
  }
}
