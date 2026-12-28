import { expandRect } from '../math/rect'
import type { FlowStore } from '../store'
import type { Rect } from '../types'

/** A visual alignment guide line in world coordinates, drawn while dragging a node. */
export interface AlignmentGuide {
  axis: 'x' | 'y'
  /** Coordinate along `axis` (x for vertical line, y for horizontal line). */
  coord: number
  /** Span start along the perpendicular axis. */
  start: number
  /** Span end along the perpendicular axis. */
  end: number
}

export interface SnapOptions {
  /** Current viewport zoom (threshold scales inversely so snapping feels constant in screen pixels). */
  zoom: number
  /** Alignment snap tolerance in screen pixels. Defaults to `6`. */
  thresholdPx?: number
  /** Optional grid snap size in world units applied when no neighbor alignment hits. */
  gridSize?: number
  /** Search radius around the dragged box in screen pixels. Defaults to `600`. */
  searchRadiusPx?: number
}

export interface SnapResult {
  dx: number
  dy: number
  guides: AlignmentGuide[]
}

const xAnchors = (box: Rect): [number, number, number] => [
  box.x,
  box.x + box.width / 2,
  box.x + box.width
]

const yAnchors = (box: Rect): [number, number, number] => [
  box.y,
  box.y + box.height / 2,
  box.y + box.height
]

/**
 * Compute alignment snap delta and visual guide lines for a dragged bounding box against nearby
 * stationary nodes. Uses the store's spatial index so cost depends only on local neighbors, even
 * in 50k-node diagrams.
 */
export const computeSnap = (
  store: FlowStore,
  draggingIds: ReadonlySet<string>,
  dragBox: Rect,
  { zoom, thresholdPx = 6, gridSize = 0, searchRadiusPx = 600 }: SnapOptions
): SnapResult => {
  const threshold = thresholdPx / Math.max(zoom, 0.01)
  const searchRadius = searchRadiusPx / Math.max(zoom, 0.01)
  const candidates = store.queryNodes(expandRect(dragBox, searchRadius))

  const dragXs = xAnchors(dragBox)
  const dragYs = yAnchors(dragBox)

  let bestDx = 0
  let bestDistX = threshold + 1
  let guideX: AlignmentGuide | null = null

  let bestDy = 0
  let bestDistY = threshold + 1
  let guideY: AlignmentGuide | null = null

  for (let index = 0; index < candidates.length; index++) {
    const node = candidates[index]
    if (!node || draggingIds.has(node.id)) continue

    const nodeBox: Rect = {
      x: node.position.x,
      y: node.position.y,
      width: node.width,
      height: node.height
    }
    const nXs = xAnchors(nodeBox)
    const nYs = yAnchors(nodeBox)

    for (const dxAnchor of dragXs) {
      for (const nx of nXs) {
        const dist = Math.abs(nx - dxAnchor)
        if (dist <= threshold && dist < bestDistX) {
          bestDistX = dist
          bestDx = nx - dxAnchor
          guideX = {
            axis: 'x',
            coord: nx,
            start: Math.min(dragBox.y, nodeBox.y),
            end: Math.max(dragBox.y + dragBox.height, nodeBox.y + nodeBox.height)
          }
        }
      }
    }

    for (const dyAnchor of dragYs) {
      for (const ny of nYs) {
        const dist = Math.abs(ny - dyAnchor)
        if (dist <= threshold && dist < bestDistY) {
          bestDistY = dist
          bestDy = ny - dyAnchor
          guideY = {
            axis: 'y',
            coord: ny,
            start: Math.min(dragBox.x, nodeBox.x),
            end: Math.max(dragBox.x + dragBox.width, nodeBox.x + nodeBox.width)
          }
        }
      }
    }
  }

  if (!guideX && gridSize > 0) {
    bestDx = Math.round(dragBox.x / gridSize) * gridSize - dragBox.x
  }
  if (!guideY && gridSize > 0) {
    bestDy = Math.round(dragBox.y / gridSize) * gridSize - dragBox.y
  }

  const guides: AlignmentGuide[] = []
  if (guideX) {
    guides.push({
      ...guideX,
      start: Math.min(dragBox.y + bestDy, guideX.start),
      end: Math.max(dragBox.y + dragBox.height + bestDy, guideX.end)
    })
  }
  if (guideY) {
    guides.push({
      ...guideY,
      start: Math.min(dragBox.x + bestDx, guideY.start),
      end: Math.max(dragBox.x + dragBox.width + bestDx, guideY.end)
    })
  }

  return { dx: bestDx, dy: bestDy, guides }
}
