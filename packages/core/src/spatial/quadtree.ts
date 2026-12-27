import { rectsIntersect } from '../math/rect'
import type { Rect } from '../types'

interface QuadtreeNode {
  bounds: Rect
  depth: number
  items: { id: string; bounds: Rect }[] | null
  children: QuadtreeNode[] | null
}

export interface QuadtreeOptions {
  /** Items kept in a node before it is split. */
  maxItems?: number
  maxDepth?: number
}

const createNode = (bounds: Rect, depth: number): QuadtreeNode => ({
  bounds,
  depth,
  items: null,
  children: null
})

/** The child quadrant that fully contains `bounds`, if there is one. */
const childContaining = (node: QuadtreeNode, bounds: Rect): QuadtreeNode | null => {
  if (!node.children) return null
  for (const child of node.children) {
    if (
      bounds.x >= child.bounds.x &&
      bounds.y >= child.bounds.y &&
      bounds.x + bounds.width <= child.bounds.x + child.bounds.width &&
      bounds.y + bounds.height <= child.bounds.y + child.bounds.height
    ) {
      return child
    }
  }
  // Boxes on a quadrant boundary stay in the parent.
  return null
}

/**
 * Index of axis-aligned boxes for "what is inside this rectangle" questions.
 * It answers with candidates; exact intersection is checked on insert and query.
 */
export class Quadtree {
  #root: QuadtreeNode
  readonly #maxItems: number
  readonly #maxDepth: number
  #size = 0

  constructor(bounds: Rect, { maxItems = 8, maxDepth = 8 }: QuadtreeOptions = {}) {
    this.#root = createNode(bounds, 0)
    this.#maxItems = maxItems
    this.#maxDepth = maxDepth
  }

  get size(): number {
    return this.#size
  }

  clear(bounds: Rect = this.#root.bounds): void {
    this.#root = createNode(bounds, 0)
    this.#size = 0
  }

  insert(id: string, bounds: Rect): void {
    this.#insert(this.#root, { id, bounds })
    this.#size++
  }

  /** Append the ids of all stored boxes that intersect `area` to `out`. */
  query(area: Rect, out: string[] = []): string[] {
    this.#query(this.#root, area, out)
    return out
  }

  #insert(node: QuadtreeNode, item: { id: string; bounds: Rect }): void {
    const child = childContaining(node, item.bounds)
    if (child) {
      this.#insert(child, item)
      return
    }

    node.items ??= []
    node.items.push(item)

    if (!node.children && node.items.length > this.#maxItems && node.depth < this.#maxDepth) {
      this.#split(node)
    }
  }

  #split(node: QuadtreeNode): void {
    const { x, y, width, height } = node.bounds
    const halfWidth = width / 2
    const halfHeight = height / 2
    node.children = [
      createNode({ x, y, width: halfWidth, height: halfHeight }, node.depth + 1),
      createNode({ x: x + halfWidth, y, width: halfWidth, height: halfHeight }, node.depth + 1),
      createNode({ x, y: y + halfHeight, width: halfWidth, height: halfHeight }, node.depth + 1),
      createNode(
        { x: x + halfWidth, y: y + halfHeight, width: halfWidth, height: halfHeight },
        node.depth + 1
      )
    ]

    const items = node.items as { id: string; bounds: Rect }[]
    node.items = null
    for (const item of items) {
      const child = childContaining(node, item.bounds)
      if (child) this.#insert(child, item)
      else (node.items ??= []).push(item)
    }
  }

  #query(node: QuadtreeNode, area: Rect, out: string[]): void {
    if (!rectsIntersect(node.bounds, area)) return

    if (node.items) {
      for (const item of node.items) {
        if (rectsIntersect(item.bounds, area)) out.push(item.id)
      }
    }
    if (node.children) {
      for (const child of node.children) this.#query(child, area, out)
    }
  }
}
