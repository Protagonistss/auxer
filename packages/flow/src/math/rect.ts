import type { Point, Rect, Size } from '../types'

export const rect = (position: Point, size: Size): Rect => ({
  x: position.x,
  y: position.y,
  width: size.width,
  height: size.height
})

/** The smallest box containing both points, in any order. */
export const rectFromPoints = (a: Point, b: Point): Rect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y)
})

/** The smallest box containing every point. Returns an empty box at the origin for an empty list. */
export const boundsOfPoints = (points: readonly Point[]): Rect => {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const point of points) {
    if (point.x < minX) minX = point.x
    if (point.y < minY) minY = point.y
    if (point.x > maxX) maxX = point.x
    if (point.y > maxY) maxY = point.y
  }
  return points.length === 0
    ? { x: 0, y: 0, width: 0, height: 0 }
    : { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

export const expandRect = (box: Rect, margin: number): Rect => ({
  x: box.x - margin,
  y: box.y - margin,
  width: box.width + margin * 2,
  height: box.height + margin * 2
})

export const rectsIntersect = (a: Rect, b: Rect): boolean =>
  a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y

export const rectContainsPoint = (box: Rect, point: Point): boolean =>
  point.x >= box.x &&
  point.x <= box.x + box.width &&
  point.y >= box.y &&
  point.y <= box.y + box.height

export const rectCenter = (box: Rect): Point => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2
})

export const rectArea = (box: Rect): number => box.width * box.height
