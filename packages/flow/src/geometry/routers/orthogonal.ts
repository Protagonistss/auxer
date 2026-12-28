import type { Point, Rect } from '../../types'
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
const OBSTACLE_MARGIN = 14
const EPS = 0.5

const segmentHitsRect = (a: Point, b: Point, box: Rect): boolean => {
  const minX = box.x - OBSTACLE_MARGIN
  const maxX = box.x + box.width + OBSTACLE_MARGIN
  const minY = box.y - OBSTACLE_MARGIN
  const maxY = box.y + box.height + OBSTACLE_MARGIN

  if (Math.abs(a.y - b.y) <= EPS) {
    const y = (a.y + b.y) / 2
    if (y <= minY || y >= maxY) return false
    return Math.max(a.x, b.x) > minX && Math.min(a.x, b.x) < maxX
  }
  if (Math.abs(a.x - b.x) <= EPS) {
    const x = (a.x + b.x) / 2
    if (x <= minX || x >= maxX) return false
    return Math.max(a.y, b.y) > minY && Math.min(a.y, b.y) < maxY
  }
  return false
}

const countHits = (points: readonly Point[], obstacles: readonly Rect[]): number => {
  let hits = 0
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i] as Point
    const b = points[i + 1] as Point
    for (let j = 0; j < obstacles.length; j++) {
      if (segmentHitsRect(a, b, obstacles[j] as Rect)) hits++
    }
  }
  return hits
}

const pathLength = (points: readonly Point[]): number => {
  let total = 0
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i] as Point
    const b = points[i + 1] as Point
    total += Math.hypot(b.x - a.x, b.y - a.y)
  }
  return total
}

/**
 * Fast local obstacle avoidance for orthogonal polylines: checks whether any segment crosses a
 * nearby obstacle box and detours around the union bounding box via the shortest collision-free
 * side. Runs in O(segments * localObstacles), zero overhead when no obstacle intersects.
 */
/** Drop redundant interior points lying strictly on the straight segment between their neighbors. */
const simplifyCollinear = (points: Point[]): Point[] => {
  if (points.length <= 2) return points
  const out: Point[] = [points[0] as Point]
  for (let i = 1; i < points.length - 1; i++) {
    const prev = out[out.length - 1] as Point
    const curr = points[i] as Point
    const next = points[i + 1] as Point
    const sameX =
      Math.abs(prev.x - curr.x) <= EPS &&
      Math.abs(curr.x - next.x) <= EPS &&
      (curr.y - prev.y) * (next.y - curr.y) >= 0
    const sameY =
      Math.abs(prev.y - curr.y) <= EPS &&
      Math.abs(curr.y - next.y) <= EPS &&
      (curr.x - prev.x) * (next.x - curr.x) >= 0
    if (sameX || sameY) continue
    out.push(curr)
  }
  out.push(points[points.length - 1] as Point)
  return out
}

const avoidObstacles = (initial: Point[], obstacles: readonly Rect[]): Point[] => {
  if (obstacles.length === 0) return initial
  let points = simplifyCollinear(initial)

  for (let round = 0; round < 2; round++) {
    let hitSegment = -1
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity

    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i] as Point
      const b = points[i + 1] as Point
      let any = false
      for (const box of obstacles) {
        if (!segmentHitsRect(a, b, box)) continue
        any = true
        if (box.x < minX) minX = box.x
        if (box.y < minY) minY = box.y
        if (box.x + box.width > maxX) maxX = box.x + box.width
        if (box.y + box.height > maxY) maxY = box.y + box.height
      }
      if (any) {
        hitSegment = i
        break
      }
    }
    if (hitSegment === -1) break

    const a = points[hitSegment] as Point
    const b = points[hitSegment + 1] as Point
    const prefix = points.slice(0, hitSegment + 1)
    const suffix = points.slice(hitSegment + 1)
    const isHorizontal = Math.abs(a.y - b.y) <= EPS

    const candidates: Point[][] = []
    if (isHorizontal) {
      const leftX = a.x <= b.x ? minX - OBSTACLE_MARGIN : maxX + OBSTACLE_MARGIN
      const rightX = a.x <= b.x ? maxX + OBSTACLE_MARGIN : minX - OBSTACLE_MARGIN
      for (const detourY of [minY - OBSTACLE_MARGIN, maxY + OBSTACLE_MARGIN]) {
        candidates.push(
          compactPoints([
            ...prefix,
            { x: leftX, y: a.y },
            { x: leftX, y: detourY },
            { x: rightX, y: detourY },
            { x: rightX, y: b.y },
            ...suffix
          ])
        )
      }
    } else {
      const topY = a.y <= b.y ? minY - OBSTACLE_MARGIN : maxY + OBSTACLE_MARGIN
      const bottomY = a.y <= b.y ? maxY + OBSTACLE_MARGIN : minY - OBSTACLE_MARGIN
      for (const detourX of [minX - OBSTACLE_MARGIN, maxX + OBSTACLE_MARGIN]) {
        candidates.push(
          compactPoints([
            ...prefix,
            { x: a.x, y: topY },
            { x: detourX, y: topY },
            { x: detourX, y: bottomY },
            { x: b.x, y: bottomY },
            ...suffix
          ])
        )
      }
    }

    let best = points
    let bestHits = countHits(points, obstacles)
    let bestLen = pathLength(points)
    for (const candidate of candidates) {
      const hits = countHits(candidate, obstacles)
      const len = pathLength(candidate)
      if (hits < bestHits || (hits === bestHits && len < bestLen)) {
        best = candidate
        bestHits = hits
        bestLen = len
      }
    }
    if (best === points) break
    points = best
  }

  return points
}

/** Channel-nudged orthogonal router with dual-end lane separation and lightweight obstacle avoidance. */
export const orthogonalRouter: EdgeRouterFn = ({
  source,
  target,
  laneOffset,
  targetLaneOffset = 0,
  obstacles,
  cornerRadius
}) => {
  const start = source.point
  const end = target.point
  const srcDir = PORT_DIRECTIONS[source.direction]
  const tgtDir = PORT_DIRECTIONS[target.direction]
  const vertical = isVerticalDirection(source.direction)
  const combinedOffset = laneOffset !== 0 ? laneOffset : targetLaneOffset
  const nudge = combinedOffset * LANE_SPACING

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

  let points = simplifyCollinear(compactPoints(raw))
  if (obstacles && obstacles.length > 0) {
    points = avoidObstacles(points, obstacles)
  }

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
