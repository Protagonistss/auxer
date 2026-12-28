import type { Point, Rect, Size, Viewport } from '../types'

export const MIN_ZOOM = 0.05
export const MAX_ZOOM = 8

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max)

export const screenToWorld = (viewport: Viewport, point: Point): Point => ({
  x: (point.x - viewport.x) / viewport.zoom,
  y: (point.y - viewport.y) / viewport.zoom
})

export const worldToScreen = (viewport: Viewport, point: Point): Point => ({
  x: point.x * viewport.zoom + viewport.x,
  y: point.y * viewport.zoom + viewport.y
})

/** Zoom by `factor` while the world point under the screen `anchor` stays there. */
export const zoomViewport = (viewport: Viewport, factor: number, anchor: Point): Viewport => {
  const zoom = clamp(viewport.zoom * factor, MIN_ZOOM, MAX_ZOOM)
  const ratio = zoom / viewport.zoom
  return {
    zoom,
    x: anchor.x - (anchor.x - viewport.x) * ratio,
    y: anchor.y - (anchor.y - viewport.y) * ratio
  }
}

export const panViewport = (viewport: Viewport, dx: number, dy: number): Viewport => ({
  ...viewport,
  x: viewport.x + dx,
  y: viewport.y + dy
})

/** The part of the world that is visible in a canvas of `size`. */
export const visibleWorldRect = (viewport: Viewport, size: Size): Rect => ({
  ...screenToWorld(viewport, { x: 0, y: 0 }),
  width: size.width / viewport.zoom,
  height: size.height / viewport.zoom
})

/** A viewport that shows all of `bounds` inside `size`, with `padding` screen pixels around it.
 * `maxZoom` keeps small content from being blown up; `1` fits like an image with `max-width: 100%`. */
export const fitViewport = (
  bounds: Rect,
  size: Size,
  padding = 48,
  maxZoom = MAX_ZOOM
): Viewport => {
  const available = {
    width: Math.max(1, size.width - padding * 2),
    height: Math.max(1, size.height - padding * 2)
  }
  const zoom = clamp(
    Math.min(
      available.width / Math.max(bounds.width, 1),
      available.height / Math.max(bounds.height, 1)
    ),
    MIN_ZOOM,
    maxZoom
  )
  return {
    zoom,
    x: (size.width - bounds.width * zoom) / 2 - bounds.x * zoom,
    y: (size.height - bounds.height * zoom) / 2 - bounds.y * zoom
  }
}
