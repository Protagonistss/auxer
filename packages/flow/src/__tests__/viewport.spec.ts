import { describe, expect, it } from 'vitest'

import { distanceToPolyline, distanceToSegment } from '../math/point'
import {
  MAX_ZOOM,
  MIN_ZOOM,
  fitViewport,
  panViewport,
  screenToWorld,
  visibleWorldRect,
  worldToScreen,
  zoomViewport
} from '../math/viewport'

const close = (actual: number, expected: number) => expect(actual).toBeCloseTo(expected, 10)

describe('viewport math', () => {
  const viewport = { x: 120, y: -40, zoom: 0.5 }

  it('world and screen conversions are inverse', () => {
    const world = { x: 321.5, y: -78.25 }
    close(screenToWorld(viewport, worldToScreen(viewport, world)).x, world.x)
    close(screenToWorld(viewport, worldToScreen(viewport, world)).y, world.y)
  })

  it('zooming keeps the world point under the anchor fixed', () => {
    for (const anchor of [
      { x: 0, y: 0 },
      { x: 400, y: 300 },
      { x: 1234.5, y: -321 }
    ]) {
      for (const factor of [1.1, 1 / 1.1, 5, 0.1]) {
        const before = screenToWorld(viewport, anchor)
        const after = screenToWorld(zoomViewport(viewport, factor, anchor), anchor)
        close(after.x, before.x)
        close(after.y, before.y)
      }
    }
  })

  it('never leaves the zoom range', () => {
    expect(zoomViewport(viewport, 100, { x: 0, y: 0 }).zoom).toBe(MAX_ZOOM)
    expect(zoomViewport(viewport, 0.001, { x: 0, y: 0 }).zoom).toBe(MIN_ZOOM)
  })

  it('panning moves the origin', () => {
    expect(panViewport(viewport, 10, -20)).toEqual({ x: 130, y: -60, zoom: 0.5 })
  })

  it('describes the visible part of the world', () => {
    const area = visibleWorldRect(viewport, { width: 400, height: 200 })
    expect(area).toEqual({ x: -240, y: 80, width: 800, height: 400 })
    expect(worldToScreen(viewport, { x: area.x, y: area.y })).toEqual({ x: 0, y: 0 })
    expect(worldToScreen(viewport, { x: area.x + area.width, y: area.y + area.height })).toEqual({
      x: 400,
      y: 200
    })
  })

  it('does not blow up small content beyond maxZoom', () => {
    const bounds = { x: 100, y: 100, width: 200, height: 100 }
    const size = { width: 1200, height: 800 }
    const fitted = fitViewport(bounds, size, 50, 1)

    expect(fitted.zoom).toBe(1)
    // Centered at 100%.
    expect(worldToScreen(fitted, { x: 200, y: 150 })).toEqual({ x: 600, y: 400 })
    expect(fitViewport(bounds, size, 50).zoom).toBeGreaterThan(1)
  })

  it('fits bounds into the canvas with padding', () => {
    const bounds = { x: 100, y: 100, width: 1000, height: 400 }
    const size = { width: 1200, height: 800 }
    const fitted = fitViewport(bounds, size, 50)

    const topLeft = worldToScreen(fitted, { x: bounds.x, y: bounds.y })
    const bottomRight = worldToScreen(fitted, {
      x: bounds.x + bounds.width,
      y: bounds.y + bounds.height
    })
    expect(topLeft.x).toBeGreaterThanOrEqual(50 - 1e-6)
    expect(topLeft.y).toBeGreaterThanOrEqual(50 - 1e-6)
    expect(bottomRight.x).toBeLessThanOrEqual(1150 + 1e-6)
    expect(bottomRight.y).toBeLessThanOrEqual(750 + 1e-6)
    // The tighter dimension touches its padding.
    expect(
      Math.min(topLeft.x - 50, 1150 - bottomRight.x, topLeft.y - 50, 750 - bottomRight.y)
    ).toBeLessThan(1e-6)
  })
})

describe('distances', () => {
  it('measures the distance to a segment and a polyline', () => {
    expect(distanceToSegment({ x: 5, y: 5 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5)
    expect(distanceToSegment({ x: -5, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5)
    expect(distanceToSegment({ x: 5, y: 5 }, { x: 3, y: 3 }, { x: 3, y: 3 })).toBeCloseTo(
      Math.SQRT2 * 2
    )
    expect(
      distanceToPolyline({ x: 5, y: 5 }, [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 }
      ])
    ).toBe(5)
  })
})
