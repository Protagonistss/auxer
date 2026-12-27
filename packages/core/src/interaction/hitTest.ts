import { nodeContainsPoint, portAnchor } from '../geometry/node'
import { distance, distanceToPolyline } from '../math/point'
import { expandRect, rectFromPoints, rectsIntersect } from '../math/rect'
import type { FlowStore, Hover } from '../store'
import type { Point } from '../types'

/** Radius of a port in screen pixels. Ports keep their size whatever the zoom level. */
export const PORT_RADIUS = 5

/** Tolerance for edges and borders in screen pixels. */
const HIT_TOLERANCE = 5

/** What is under a world point: a port, then a node, then an edge, or nothing. */
export const hitTest = (store: FlowStore, world: Point, zoom: number): Hover => {
  const tolerance = HIT_TOLERANCE / zoom
  const portReach = (PORT_RADIUS + 3) / zoom
  const reach = Math.max(tolerance, portReach)

  const near = store.queryNodes(expandRect(rectFromPoints(world, world), reach))
  // Small boxes first, so a node inside another one wins.
  near.sort((a, b) => a.width * a.height - b.width * b.height)

  for (const node of near) {
    for (const port of store.nodeDefinition(node).ports) {
      if (distance(portAnchor(node, port), world) <= portReach) {
        return { kind: 'port', node: node.id, port: port.id }
      }
    }
  }
  for (const node of near) {
    if (nodeContainsPoint(node, store.nodeDefinition(node).shape, world))
      return { kind: 'node', id: node.id }
  }

  const area = expandRect(rectFromPoints(world, world), tolerance)
  let closest: { id: string; distance: number } | null = null
  for (const id of store.edges.keys()) {
    const geometry = store.edgeGeometry(id)
    if (!geometry || !rectsIntersect(geometry.bounds, area)) continue
    const current = distanceToPolyline(world, geometry.points)
    if (current <= tolerance && (!closest || current < closest.distance))
      closest = { id, distance: current }
  }
  return closest ? { kind: 'edge', id: closest.id } : null
}
