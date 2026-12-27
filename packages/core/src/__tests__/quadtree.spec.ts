import { describe, expect, it } from 'vitest'

import { Quadtree } from '../spatial/quadtree'

const WORLD = { x: -1000, y: -1000, width: 2000, height: 2000 }
const box = (x: number, y: number, width = 10, height = 10) => ({ x, y, width, height })

describe('Quadtree', () => {
  it('finds the boxes that intersect the query area, and only those', () => {
    const tree = new Quadtree(WORLD)
    tree.insert('a', box(0, 0))
    tree.insert('b', box(500, 500))
    tree.insert('c', box(990, 990))
    tree.insert('d', box(-1000, -1000))

    expect(tree.query(box(-5, -5, 20, 20)).toSorted()).toEqual(['a'])
    expect(tree.query(WORLD).toSorted()).toEqual(['a', 'b', 'c', 'd'])
    expect(tree.query(box(495, 495, 10, 10))).toEqual(['b'])
    expect(tree.size).toBe(4)
  })

  it('keeps working after splitting, even with a tiny capacity', () => {
    const tree = new Quadtree(WORLD, { maxItems: 2, maxDepth: 6 })
    const placed: { id: string; x: number; y: number }[] = []
    for (let index = 0; index < 500; index++) {
      const x = ((index * 37) % 1900) - 950
      const y = ((index * 91) % 1900) - 950
      tree.insert(`n${index}`, box(x, y))
      placed.push({ id: `n${index}`, x, y })
    }

    // Brute force as the reference.
    const area = box(0, 0, 300, 300)
    const expected = placed.filter(
      (node) => node.x <= 300 && node.x + 10 >= 0 && node.y <= 300 && node.y + 10 >= 0
    )
    expect(tree.query(area).toSorted()).toEqual(expected.map((node) => node.id).toSorted())
    expect(tree.size).toBe(500)
  })

  it('reports boxes that straddle a quadrant boundary', () => {
    const tree = new Quadtree(WORLD, { maxItems: 1 })
    tree.insert('straddling', box(-5, -5, 10, 10))
    expect(tree.query(box(995, 995, 5, 5))).toEqual([])
    expect(tree.query(box(-1, -1, 2, 2))).toEqual(['straddling'])
  })

  it('clear() empties the index', () => {
    const tree = new Quadtree(WORLD)
    tree.insert('a', box(0, 0))
    tree.clear()
    expect(tree.size).toBe(0)
    expect(tree.query(WORLD)).toEqual([])
  })
})
