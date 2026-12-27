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
const BUS_STUB = 28

/**
 * Shared-trunk bus router: edges leaving the same port merge onto a single horizontal/vertical
 * trunk line before branching into their target ports.
 */
export const busRouter: EdgeRouterFn = ({ source, target, laneOffset, cornerRadius }) => {
  const start = source.point
  const end = target.point
  const srcDir = PORT_DIRECTIONS[source.direction]
  const tgtDir = PORT_DIRECTIONS[target.direction]
  const vertical = isVerticalDirection(source.direction)

  let raw: Point[]
  if (vertical && isVerticalDirection(target.direction)) {
    const forward =
      (source.direction === 'down' && end.y >= start.y + BUS_STUB * 1.2) ||
      (source.direction === 'up' && end.y <= start.y - BUS_STUB * 1.2)
    const trunkY = forward ? start.y + srcDir.y * BUS_STUB : start.y + srcDir.y * APPROACH
    if (forward) {
      raw = [start, { x: start.x, y: trunkY }, { x: end.x, y: trunkY }, end]
    } else {
      const sideX = (start.x + end.x) / 2 + (laneOffset === 0 ? 48 : laneOffset * 28)
      const targetStubY = end.y + tgtDir.y * APPROACH
      raw = [
        start,
        { x: start.x, y: trunkY },
        { x: sideX, y: trunkY },
        { x: sideX, y: targetStubY },
        { x: end.x, y: targetStubY },
        end
      ]
    }
  } else if (!vertical && !isVerticalDirection(target.direction)) {
    const forward =
      (source.direction === 'right' && end.x >= start.x + BUS_STUB * 1.2) ||
      (source.direction === 'left' && end.x <= start.x - BUS_STUB * 1.2)
    const trunkX = forward ? start.x + srcDir.x * BUS_STUB : start.x + srcDir.x * APPROACH
    if (forward) {
      raw = [start, { x: trunkX, y: start.y }, { x: trunkX, y: end.y }, end]
    } else {
      const sideY = (start.y + end.y) / 2 + (laneOffset === 0 ? 48 : laneOffset * 28)
      const targetStubX = end.x + tgtDir.x * APPROACH
      raw = [
        start,
        { x: trunkX, y: start.y },
        { x: trunkX, y: sideY },
        { x: targetStubX, y: sideY },
        { x: targetStubX, y: end.y },
        end
      ]
    }
  } else {
    const elbow = vertical ? { x: start.x, y: end.y } : { x: end.x, y: start.y }
    raw = [start, elbow, end]
  }

  const points = compactPoints(raw)
  return {
    kind: 'polyline',
    control1: null,
    control2: null,
    points,
    labelPosition: polylineMidpoint(points),
    endAngle: tangentAtEnd(points, start, end),
    cornerRadius: Math.min(cornerRadius, 8)
  }
}
