import { rect, rectContainsPoint } from '../math/rect'
import type { FlowNode, NodeShape, Point, PortDefinition, Rect } from '../types'

export const nodeRect = (node: FlowNode): Rect => rect(node.position, node)

/** World position of a port. */
export const portAnchor = (node: FlowNode, port: PortDefinition): Point => ({
  x: node.position.x + port.x * node.width,
  y: node.position.y + port.y * node.height
})

const roundedRectContains = (box: Rect, radius: number, point: Point): boolean => {
  const inner = {
    x: box.x + radius,
    y: box.y + radius,
    width: box.width - radius * 2,
    height: box.height - radius * 2
  }
  if (rectContainsPoint(inner, point)) return true

  // Otherwise the point has to be inside one of the corner arcs.
  const radiusSquared = radius * radius
  const corners = [
    { x: inner.x, y: inner.y },
    { x: inner.x + inner.width, y: inner.y },
    { x: inner.x, y: inner.y + inner.height },
    { x: inner.x + inner.width, y: inner.y + inner.height }
  ]
  return corners.some(
    (corner) => (point.x - corner.x) ** 2 + (point.y - corner.y) ** 2 <= radiusSquared
  )
}

/** Whether `point` lies on a node. Shapes that are smaller than their box (diamond, pill) are honoured. */
export const nodeContainsPoint = (node: FlowNode, shape: NodeShape, point: Point): boolean => {
  const box = nodeRect(node)
  if (!rectContainsPoint(box, point)) return false

  switch (shape) {
    case 'diamond': {
      const centerX = box.x + box.width / 2
      const centerY = box.y + box.height / 2
      return (
        Math.abs(point.x - centerX) / (box.width / 2) +
          Math.abs(point.y - centerY) / (box.height / 2) <=
        1
      )
    }
    case 'pill':
      return roundedRectContains(box, box.height / 2, point)
    case 'circle':
      return roundedRectContains(box, Math.min(box.width, box.height) / 2, point)
    default:
      return true
  }
}
