import type { Point } from '../../types'
import {
  compactPoints,
  isVerticalDirection,
  polylineMidpoint,
  PORT_DIRECTIONS,
  tangentAtEnd
} from './helpers'
import type { EdgeRouterFn } from './types'

const APPROACH = 24
const LANE_SPACING = 12

/** Channel-nudged orthogonal router: separates parallel corridor segments into distinct tracks. */
export const orthogonalRouter: EdgeRouterFn = ({ source, target, laneOffset, cornerRadius }) => {
  const start = source.point
  const end = target.point
  const srcDir = PORT_DIRECTIONS[source.direction]
  const tgtDir = PORT_DIRECTIONS[target.direction]
  const vertical = isVerticalDirection(source.direction)
  const nudge = laneOffset * LANE_SPACING

  let raw: Point[]
  if (vertical && isVerticalDirection(target.direction)) {
    const forward =
      (source.direction === 'down' && end.y > start.y + APPROACH) ||
      (source.direction === 'up' && end.y < start.y - APPROACH)
    if (forward) {
      const minTrack = Math.min(start.y, end.y) + APPROACH * 0.65
      const maxTrack = Math.max(start.y, end.y) - APPROACH * 0.65
      const midY = Math.max(minTrack, Math.min(maxTrack, (start.y + end.y) / 2 + nudge))
      raw = [start, { x: start.x, y: midY }, { x: end.x, y: midY }, end]
    } else {
      const outY = start.y + srcDir.y * (APPROACH + Math.abs(nudge))
      const inY = end.y + tgtDir.y * APPROACH
      const sideX = (start.x + end.x) / 2 + (nudge !== 0 ? nudge * 2 : 40)
      raw = [
        start,
        { x: start.x, y: outY },
        { x: sideX, y: outY },
        { x: sideX, y: inY },
        { x: end.x, y: inY },
        end
      ]
    }
  } else if (!vertical && !isVerticalDirection(target.direction)) {
    const forward =
      (source.direction === 'right' && end.x > start.x + APPROACH) ||
      (source.direction === 'left' && end.x < start.x - APPROACH)
    if (forward) {
      const minTrack = Math.min(start.x, end.x) + APPROACH * 0.65
      const maxTrack = Math.max(start.x, end.x) - APPROACH * 0.65
      const midX = Math.max(minTrack, Math.min(maxTrack, (start.x + end.x) / 2 + nudge))
      raw = [start, { x: midX, y: start.y }, { x: midX, y: end.y }, end]
    } else {
      const outX = start.x + srcDir.x * (APPROACH + Math.abs(nudge))
      const inX = end.x + tgtDir.x * APPROACH
      const sideY = (start.y + end.y) / 2 + (nudge !== 0 ? nudge * 2 : 40)
      raw = [
        start,
        { x: outX, y: start.y },
        { x: outX, y: sideY },
        { x: inX, y: sideY },
        { x: inX, y: end.y },
        end
      ]
    }
  } else {
    const out = { x: start.x + srcDir.x * APPROACH, y: start.y + srcDir.y * APPROACH }
    const leadIn = { x: end.x + tgtDir.x * APPROACH, y: end.y + tgtDir.y * APPROACH }
    const middle = vertical ? { x: out.x, y: leadIn.y } : { x: leadIn.x, y: out.y }
    raw = [start, out, middle, leadIn, end]
  }

  const points = compactPoints(raw)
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
