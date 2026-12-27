import { describe, expect, it } from 'vitest'

import { rectsIntersect } from '../math/rect'
import { SpatialHashGrid } from '../spatial/grid'
import type { Rect } from '../types'

describe('SpatialHashGrid', () => {
  it('inserts, updates in-place and across cells, and removes items accurately', () => {
    const grid = new SpatialHashGrid({ cellSize: 100 })
    grid.insert('a', { x: 10, y: 10, width: 40, height: 40 })
    grid.insert('b', { x: 250, y: 250, width: 50, height: 50 })

    expect(grid.size).toBe(2)
    expect(grid.query({ x: 0, y: 0, width: 100, height: 100 })).toEqual(['a'])

    // Small in-cell move.
    grid.update('a', { x: 20, y: 20, width: 40, height: 40 })
    expect(grid.query({ x: 0, y: 0, width: 100, height: 100 })).toEqual(['a'])

    // Cross-cell move into negative coordinates.
    grid.update('a', { x: -320, y: -150, width: 40, height: 40 })
    expect(grid.query({ x: 0, y: 0, width: 100, height: 100 })).toEqual([])
    expect(grid.query({ x: -400, y: -200, width: 150, height: 150 })).toEqual(['a'])

    expect(grid.remove('a')).toBe(true)
    expect(grid.remove('a')).toBe(false)
    expect(grid.size).toBe(1)
    expect(grid.query({ x: -400, y: -200, width: 150, height: 150 })).toEqual([])
  })

  it('handles oversized items in the overflow bucket and wide viewport queries without duplicates', () => {
    const grid = new SpatialHashGrid({ cellSize: 64, maxCellsPerItem: 4 })
    const boxes: Array<{ id: string; rect: Rect }> = [
      { id: 'huge', rect: { x: -500, y: -500, width: 2000, height: 2000 } },
      { id: 'n1', rect: { x: 10, y: 10, width: 80, height: 80 } },
      { id: 'n2', rect: { x: 500, y: 500, width: 80, height: 80 } }
    ]
    for (const item of boxes) grid.insert(item.id, item.rect)

    // Small query overlapping multiple cells of n1 + huge.
    const small = grid.query({ x: 0, y: 0, width: 120, height: 120 }).toSorted()
    expect(small).toEqual(['huge', 'n1'])

    // Very wide query triggers the direct entry-scan fast path.
    const hugeArea: Rect = { x: -10_000, y: -10_000, width: 20_000, height: 20_000 }
    const expected = boxes
      .filter((item) => rectsIntersect(item.rect, hugeArea))
      .map((item) => item.id)
      .toSorted()
    expect(grid.query(hugeArea).toSorted()).toEqual(expected)
  })
})
