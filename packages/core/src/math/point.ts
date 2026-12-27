import type { Point } from '../types'

/** Distance between two points. */
export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)

/** Distance from `point` to the segment `[a, b]`. */
export const distanceToSegment = (point: Point, a: Point, b: Point): number => {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSquared = dx * dx + dy * dy
  if (lengthSquared === 0) return distance(point, a)

  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared))
  return distance(point, { x: a.x + t * dx, y: a.y + t * dy })
}

/** Distance from `point` to the nearest part of a polyline. */
export const distanceToPolyline = (point: Point, points: readonly Point[]): number => {
  let best = Infinity
  for (let index = 1; index < points.length; index++) {
    const current = distanceToSegment(point, points[index - 1], points[index])
    if (current < best) best = current
  }
  return best
}
