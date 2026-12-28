import { describe, expect, it } from 'vitest'

import { computeEdgeGeometry, type PortAnchor } from '../geometry/edge'
import { nodeContainsPoint, portAnchor } from '../geometry/node'
import type { FlowNode, Point, PortDirection } from '../types'

const anchor = (x: number, y: number, direction: PortDirection): PortAnchor => ({
  point: { x, y },
  direction
})

const aligned = (a: Point, b: Point) => a.x === b.x || a.y === b.y

const OPPOSITE: Record<PortDirection, PortDirection> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left'
}

/** Whether the segment `from -> to` runs along `direction`. */
const runsAlong = (from: Point, to: Point, direction: PortDirection): boolean => {
  switch (direction) {
    case 'down':
      return to.x === from.x && to.y > from.y
    case 'up':
      return to.x === from.x && to.y < from.y
    case 'right':
      return to.y === from.y && to.x > from.x
    case 'left':
      return to.y === from.y && to.x < from.x
  }
}

describe('computeEdgeGeometry', () => {
  it('draws a straight edge as one segment', () => {
    const geometry = computeEdgeGeometry(
      'e',
      'straight',
      anchor(0, 10, 'down'),
      anchor(100, 200, 'up')
    )

    expect(geometry.kind).toBe('line')
    expect(geometry.points).toEqual([
      { x: 0, y: 10 },
      { x: 100, y: 200 }
    ])
    expect(geometry.bounds).toEqual({ x: 0, y: 10, width: 100, height: 190 })
  })

  it('lets a bezier edge leave and arrive along the port directions', () => {
    const geometry = computeEdgeGeometry(
      'e',
      'bezier',
      anchor(0, 0, 'down'),
      anchor(300, 400, 'up')
    )

    expect(geometry.kind).toBe('bezier')
    expect(geometry.points[0]).toEqual({ x: 0, y: 0 })
    expect(geometry.points.at(-1)).toEqual({ x: 300, y: 400 })
    expect(geometry.control1?.x).toBe(0)
    expect(geometry.control1?.y).toBeGreaterThan(0)
    expect(geometry.control2?.x).toBe(300)
    expect(geometry.control2?.y).toBeLessThan(400)

    for (const point of geometry.points) {
      expect(point.x).toBeGreaterThanOrEqual(geometry.bounds.x - 1e-9)
      expect(point.y).toBeGreaterThanOrEqual(geometry.bounds.y - 1e-9)
      expect(point.x).toBeLessThanOrEqual(geometry.bounds.x + geometry.bounds.width + 1e-9)
      expect(point.y).toBeLessThanOrEqual(geometry.bounds.y + geometry.bounds.height + 1e-9)
    }
  })

  it('routes orthogonal edges with axis-aligned segments that respect the port directions', () => {
    const cases: [PortAnchor, PortAnchor][] = [
      [anchor(0, 0, 'down'), anchor(300, 400, 'up')],
      [anchor(0, 0, 'down'), anchor(0, 400, 'up')],
      [anchor(0, 0, 'right'), anchor(300, -200, 'up')],
      [anchor(0, 0, 'right'), anchor(300, 0, 'left')],
      [anchor(0, 0, 'down'), anchor(300, 60, 'left')]
    ]

    for (const [source, target] of cases) {
      const geometry = computeEdgeGeometry('e', 'orthogonal', source, target)
      const points = geometry.points
      const last = points.length - 1

      expect(geometry.kind).toBe('polyline')
      expect(points[0]).toEqual(source.point)
      expect(points[last]).toEqual(target.point)
      // Leaves along the outward direction of the source port and arrives against the outward direction of the target port.
      expect(runsAlong(points[0], points[1], source.direction)).toBe(true)
      expect(runsAlong(points[last - 1], points[last], OPPOSITE[target.direction])).toBe(true)
      for (let index = 1; index < points.length; index++) {
        expect(aligned(points[index - 1], points[index])).toBe(true)
      }
    }
  })

  it('separates orthogonal siblings into distinct lanes and supports bus routing', () => {
    const src = anchor(100, 0, 'down')
    const tgtA = anchor(300, 200, 'up')
    const tgtB = anchor(350, 200, 'up')

    const leftLane = computeEdgeGeometry('e1', 'orthogonal', src, tgtA, { laneOffset: -0.5 })
    const rightLane = computeEdgeGeometry('e2', 'orthogonal', src, tgtB, { laneOffset: 0.5 })
    expect(leftLane.points[1]?.y).not.toBe(rightLane.points[1]?.y)

    const busA = computeEdgeGeometry('b1', 'bus', src, tgtA)
    const busB = computeEdgeGeometry('b2', 'bus', src, tgtB)
    expect(busA.kind).toBe('polyline')
    expect(busA.points[1]?.y).toBe(busB.points[1]?.y)
  })

  it('detours orthogonal edges around blocking obstacle rectangles', () => {
    const blocker = { x: 60, y: 120, width: 80, height: 60 }
    const geo = computeEdgeGeometry(
      'e',
      'orthogonal',
      anchor(100, 0, 'down'),
      anchor(100, 300, 'up'),
      {
        obstacles: [blocker]
      }
    )

    expect(geo.points.length).toBeGreaterThan(2)
    // No segment interior should cut through the blocker box.
    for (let index = 1; index < geo.points.length; index++) {
      const a = geo.points[index - 1] as Point
      const b = geo.points[index] as Point
      expect(aligned(a, b)).toBe(true)
      if (a.x === b.x && a.x > blocker.x && a.x < blocker.x + blocker.width) {
        expect(
          Math.max(a.y, b.y) <= blocker.y || Math.min(a.y, b.y) >= blocker.y + blocker.height
        ).toBe(true)
      }
    }
  })
})

describe('node geometry', () => {
  const node: FlowNode = {
    id: 'n',
    type: 'decision',
    label: '',
    position: { x: 100, y: 100 },
    width: 100,
    height: 100
  }

  it('places ports relative to the node box', () => {
    expect(portAnchor(node, { id: 'out', x: 0.5, y: 1, direction: 'down' })).toEqual({
      x: 150,
      y: 200
    })
  })

  it('only counts points that are on the shape, not merely in its box', () => {
    const corner = { x: 102, y: 102 }
    const center = { x: 150, y: 150 }
    const leftEdge = { x: 101, y: 150 }

    expect(nodeContainsPoint(node, 'rect', corner)).toBe(true)
    expect(nodeContainsPoint(node, 'diamond', corner)).toBe(false)
    expect(nodeContainsPoint(node, 'diamond', center)).toBe(true)
    expect(nodeContainsPoint(node, 'pill', corner)).toBe(false)
    expect(nodeContainsPoint(node, 'pill', leftEdge)).toBe(true)
    expect(nodeContainsPoint(node, 'circle', corner)).toBe(false)
    expect(nodeContainsPoint(node, 'circle', { x: 150, y: 101 })).toBe(true)
    expect(nodeContainsPoint(node, 'rect', { x: 99, y: 150 })).toBe(false)
  })
})
