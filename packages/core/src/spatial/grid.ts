import { rectsIntersect } from '../math/rect'
import type { Rect } from '../types'

/** Common contract for spatial indexes used by FlowStore. */
export interface SpatialIndex {
  readonly size: number
  insert(id: string, bounds: Rect): void
  update(id: string, bounds: Rect): void
  remove(id: string): boolean
  query(area: Rect, out?: string[]): string[]
  clear(): void
}

export interface SpatialHashGridOptions {
  /** World-unit size of a single grid cell. */
  cellSize?: number
  /** Boxes spanning more cells than this live in an overflow list instead of flooding the grid. */
  maxCellsPerItem?: number
}

interface GridEntry {
  id: string
  minX: number
  minY: number
  maxX: number
  maxY: number
  cMinX: number
  cMinY: number
  cMaxX: number
  cMaxY: number
  large: boolean
  stamp: number
}

/**
 * Pack signed 26-bit cell coordinates into one safe integer key so hot paths never allocate
 * strings. With `cellSize = 256` this spans roughly ±8.5 billion world units.
 */
const CELL_OFFSET = 33_554_432
const CELL_STRIDE = 67_108_864

const cellKey = (cx: number, cy: number): number =>
  (cx + CELL_OFFSET) * CELL_STRIDE + (cy + CELL_OFFSET)

/**
 * Incremental spatial index backed by a uniform hash grid with an overflow set for oversized boxes.
 *
 * - Insert / update / remove of a single entity are O(1) in typical diagrams.
 * - Small moves that stay within the same grid cells update coordinates in place without touching
 *   any buckets.
 * - Very wide viewport queries (e.g. zoomed out to the whole diagram) automatically fall back to a
 *   linear scan over entries rather than iterating thousands of empty cells.
 */
export class SpatialHashGrid implements SpatialIndex {
  readonly #cellSize: number
  readonly #invCellSize: number
  readonly #maxCellsPerItem: number
  readonly #entries = new Map<string, GridEntry>()
  readonly #cells = new Map<number, Set<GridEntry>>()
  readonly #large = new Set<GridEntry>()
  #stamp = 0

  constructor({ cellSize = 256, maxCellsPerItem = 64 }: SpatialHashGridOptions = {}) {
    this.#cellSize = cellSize
    this.#invCellSize = 1 / cellSize
    this.#maxCellsPerItem = maxCellsPerItem
  }

  get size(): number {
    return this.#entries.size
  }

  get cellSize(): number {
    return this.#cellSize
  }

  clear(): void {
    this.#entries.clear()
    this.#cells.clear()
    this.#large.clear()
    this.#stamp = 0
  }

  insert(id: string, bounds: Rect): void {
    if (this.#entries.has(id)) {
      this.update(id, bounds)
      return
    }
    const minX = bounds.x
    const minY = bounds.y
    const maxX = bounds.x + bounds.width
    const maxY = bounds.y + bounds.height
    const cMinX = Math.floor(minX * this.#invCellSize)
    const cMinY = Math.floor(minY * this.#invCellSize)
    const cMaxX = Math.floor(maxX * this.#invCellSize)
    const cMaxY = Math.floor(maxY * this.#invCellSize)
    const span = (cMaxX - cMinX + 1) * (cMaxY - cMinY + 1)
    const large = span > this.#maxCellsPerItem

    const entry: GridEntry = {
      id,
      minX,
      minY,
      maxX,
      maxY,
      cMinX,
      cMinY,
      cMaxX,
      cMaxY,
      large,
      stamp: 0
    }
    this.#entries.set(id, entry)
    this.#addToBuckets(entry)
  }

  update(id: string, bounds: Rect): void {
    const entry = this.#entries.get(id)
    if (!entry) {
      this.insert(id, bounds)
      return
    }

    const minX = bounds.x
    const minY = bounds.y
    const maxX = bounds.x + bounds.width
    const maxY = bounds.y + bounds.height
    const cMinX = Math.floor(minX * this.#invCellSize)
    const cMinY = Math.floor(minY * this.#invCellSize)
    const cMaxX = Math.floor(maxX * this.#invCellSize)
    const cMaxY = Math.floor(maxY * this.#invCellSize)
    const large = (cMaxX - cMinX + 1) * (cMaxY - cMinY + 1) > this.#maxCellsPerItem

    entry.minX = minX
    entry.minY = minY
    entry.maxX = maxX
    entry.maxY = maxY

    // Fast path: bucket membership did not change, so no hash table mutations are needed.
    if (
      entry.large === large &&
      (large ||
        (entry.cMinX === cMinX &&
          entry.cMinY === cMinY &&
          entry.cMaxX === cMaxX &&
          entry.cMaxY === cMaxY))
    ) {
      return
    }

    this.#removeFromBuckets(entry)
    entry.cMinX = cMinX
    entry.cMinY = cMinY
    entry.cMaxX = cMaxX
    entry.cMaxY = cMaxY
    entry.large = large
    this.#addToBuckets(entry)
  }

  remove(id: string): boolean {
    const entry = this.#entries.get(id)
    if (!entry) return false
    this.#removeFromBuckets(entry)
    this.#entries.delete(id)
    return true
  }

  query(area: Rect, out: string[] = []): string[] {
    if (this.#entries.size === 0) return out

    const aMinX = area.x
    const aMinY = area.y
    const aMaxX = area.x + area.width
    const aMaxY = area.y + area.height
    const cMinX = Math.floor(aMinX * this.#invCellSize)
    const cMinY = Math.floor(aMinY * this.#invCellSize)
    const cMaxX = Math.floor(aMaxX * this.#invCellSize)
    const cMaxY = Math.floor(aMaxY * this.#invCellSize)
    const cellCount = (cMaxX - cMinX + 1) * (cMaxY - cMinY + 1)

    // When zoomed far out, scanning stored entries directly beats probing tens of thousands of cells.
    if (cellCount > this.#entries.size) {
      for (const entry of this.#entries.values()) {
        if (
          entry.minX <= aMaxX &&
          entry.maxX >= aMinX &&
          entry.minY <= aMaxY &&
          entry.maxY >= aMinY
        ) {
          out.push(entry.id)
        }
      }
      return out
    }

    const stamp = ++this.#stamp
    for (let cx = cMinX; cx <= cMaxX; cx++) {
      for (let cy = cMinY; cy <= cMaxY; cy++) {
        const bucket = this.#cells.get(cellKey(cx, cy))
        if (!bucket) continue
        for (const entry of bucket) {
          if (entry.stamp === stamp) continue
          entry.stamp = stamp
          if (
            entry.minX <= aMaxX &&
            entry.maxX >= aMinX &&
            entry.minY <= aMaxY &&
            entry.maxY >= aMinY
          ) {
            out.push(entry.id)
          }
        }
      }
    }

    if (this.#large.size > 0) {
      for (const entry of this.#large) {
        if (entry.stamp === stamp) continue
        entry.stamp = stamp
        if (
          rectsIntersect(
            {
              x: entry.minX,
              y: entry.minY,
              width: entry.maxX - entry.minX,
              height: entry.maxY - entry.minY
            },
            area
          )
        ) {
          out.push(entry.id)
        }
      }
    }

    return out
  }

  #addToBuckets(entry: GridEntry): void {
    if (entry.large) {
      this.#large.add(entry)
      return
    }
    for (let cx = entry.cMinX; cx <= entry.cMaxX; cx++) {
      for (let cy = entry.cMinY; cy <= entry.cMaxY; cy++) {
        const key = cellKey(cx, cy)
        let bucket = this.#cells.get(key)
        if (!bucket) this.#cells.set(key, (bucket = new Set()))
        bucket.add(entry)
      }
    }
  }

  #removeFromBuckets(entry: GridEntry): void {
    if (entry.large) {
      this.#large.delete(entry)
      return
    }
    for (let cx = entry.cMinX; cx <= entry.cMaxX; cx++) {
      for (let cy = entry.cMinY; cy <= entry.cMaxY; cy++) {
        const key = cellKey(cx, cy)
        const bucket = this.#cells.get(key)
        if (!bucket) continue
        bucket.delete(entry)
        if (bucket.size === 0) this.#cells.delete(key)
      }
    }
  }
}
