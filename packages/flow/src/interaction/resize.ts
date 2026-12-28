import type { FlowNode, Point, Rect } from '../types'

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

export interface ResizeHandlePoint {
  handle: ResizeHandle
  point: Point
}

export const RESIZE_HANDLE_SIZE = 7
export const MIN_NODE_WIDTH = 48
export const MIN_NODE_HEIGHT = 32

const HANDLE_FACTORS: ReadonlyArray<readonly [ResizeHandle, number, number]> = [
  ['nw', 0, 0],
  ['n', 0.5, 0],
  ['ne', 1, 0],
  ['e', 1, 0.5],
  ['se', 1, 1],
  ['s', 0.5, 1],
  ['sw', 0, 1],
  ['w', 0, 0.5]
]

/** World coordinates of the 8 standard resize handles around a node's bounding box. */
export const resizeHandlePoints = (node: FlowNode): ResizeHandlePoint[] =>
  HANDLE_FACTORS.map(([handle, fx, fy]) => ({
    handle,
    point: {
      x: node.position.x + fx * node.width,
      y: node.position.y + fy * node.height
    }
  }))

/** Find which resize handle of `node` lies under `world`, if any. */
export const hitTestResizeHandle = (
  node: FlowNode,
  world: Point,
  zoom: number
): ResizeHandle | null => {
  const reach = (RESIZE_HANDLE_SIZE / 2 + 4) / Math.max(zoom, 0.01)
  for (const [handle, fx, fy] of HANDLE_FACTORS) {
    const hx = node.position.x + fx * node.width
    const hy = node.position.y + fy * node.height
    if (Math.abs(world.x - hx) <= reach && Math.abs(world.y - hy) <= reach) return handle
  }
  return null
}

/** Compute the new bounding rect after dragging `handle` by `(dx, dy)` from `origin`. */
export const computeResizedRect = (
  origin: Rect,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  minWidth = MIN_NODE_WIDTH,
  minHeight = MIN_NODE_HEIGHT
): Rect => {
  let left = origin.x
  let top = origin.y
  let right = origin.x + origin.width
  let bottom = origin.y + origin.height

  if (handle.includes('w')) left = Math.min(right - minWidth, left + dx)
  if (handle.includes('e')) right = Math.max(left + minWidth, right + dx)
  if (handle.includes('n')) top = Math.min(bottom - minHeight, top + dy)
  if (handle.includes('s')) bottom = Math.max(top + minHeight, bottom + dy)

  return {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top
  }
}

export const cursorForResizeHandle = (
  handle: ResizeHandle
): 'nwse-resize' | 'nesw-resize' | 'ns-resize' | 'ew-resize' => {
  switch (handle) {
    case 'nw':
    case 'se':
      return 'nwse-resize'
    case 'ne':
    case 'sw':
      return 'nesw-resize'
    case 'n':
    case 's':
      return 'ns-resize'
    case 'e':
    case 'w':
      return 'ew-resize'
  }
}
