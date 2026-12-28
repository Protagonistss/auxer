import type { Point, PortDirection } from '../../types'

export const PORT_DIRECTIONS: Record<PortDirection, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 }
}

export const isVerticalDirection = (direction: PortDirection): boolean =>
  direction === 'up' || direction === 'down'

/** Remove consecutive duplicate points so corner rounding and tangent math never see zero-length segments. */
export const compactPoints = (raw: readonly Point[]): Point[] => {
  const out: Point[] = []
  for (const point of raw) {
    const prev = out[out.length - 1]
    if (!prev || Math.abs(prev.x - point.x) > 0.01 || Math.abs(prev.y - point.y) > 0.01) {
      out.push(point)
    }
  }
  return out
}

/** Point halfway along the arc length of a polyline. */
export const polylineMidpoint = (points: readonly Point[]): Point => {
  if (points.length === 0) return { x: 0, y: 0 }
  if (points.length === 1) return points[0] as Point
  if (points.length === 2) {
    const a = points[0] as Point
    const b = points[1] as Point
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  }

  let total = 0
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1] as Point
    const b = points[index] as Point
    total += Math.hypot(b.x - a.x, b.y - a.y)
  }
  if (total === 0) return points[0] as Point

  const half = total / 2
  let walked = 0
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1] as Point
    const b = points[index] as Point
    const seg = Math.hypot(b.x - a.x, b.y - a.y)
    if (walked + seg >= half && seg > 0) {
      const ratio = (half - walked) / seg
      return { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio }
    }
    walked += seg
  }
  return points[points.length - 1] as Point
}

export const tangentAtEnd = (points: readonly Point[], fallbackFrom: Point, end: Point): number => {
  for (let index = points.length - 2; index >= 0; index--) {
    const prev = points[index] as Point
    const dx = end.x - prev.x
    const dy = end.y - prev.y
    if (dx !== 0 || dy !== 0) return Math.atan2(dy, dx)
  }
  return Math.atan2(end.y - fallbackFrom.y, end.x - fallbackFrom.x)
}
