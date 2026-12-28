import type { Rect } from '../core'
import type { CorridorSide } from './types'

const SEGMENT_GAP = 18
const LABEL_PAD = 12
const LINE_LABEL_PAD = 12
const MAX_LANES = 64

interface LaneRecord {
  coord: number
  intervals: Array<{ start: number; end: number }>
}

export interface CorridorAllocation {
  side: CorridorSide
  lane: number
  coord: number
}

const boxesOverlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width + LABEL_PAD &&
  a.x + a.width + LABEL_PAD > b.x &&
  a.y < b.y + b.height + LABEL_PAD &&
  a.y + a.height + LABEL_PAD > b.y

const intervalsOverlap = (aStart: number, aEnd: number, bStart: number, bEnd: number): boolean =>
  aStart < bEnd + SEGMENT_GAP && aEnd + SEGMENT_GAP > bStart

/** True when a corridor line segment at `coord` spanning `[start, end]` cuts through `labelBox`. */
const lineHitsLabel = (
  isLR: boolean,
  coord: number,
  start: number,
  end: number,
  label: Rect
): boolean => {
  if (isLR) {
    return (
      coord > label.y - LINE_LABEL_PAD &&
      coord < label.y + label.height + LINE_LABEL_PAD &&
      end > label.x - LINE_LABEL_PAD &&
      start < label.x + label.width + LINE_LABEL_PAD
    )
  }
  return (
    coord > label.x - LINE_LABEL_PAD &&
    coord < label.x + label.width + LINE_LABEL_PAD &&
    end > label.y - LINE_LABEL_PAD &&
    start < label.y + label.height + LINE_LABEL_PAD
  )
}

/**
 * Dual-sided orthogonal corridor allocator with:
 * - primary-axis interval packing (no two edges on the same track overlap or touch)
 * - 2D label-vs-label collision avoidance
 * - 2D line-vs-label collision avoidance (no outer track line cuts through an inner track's label)
 */
export class CorridorAllocator {
  readonly #isLR: boolean
  readonly #bodyCrossStart: number
  readonly #bodyCrossEnd: number
  readonly #laneGap: number
  readonly #lanes: Record<CorridorSide, Map<number, LaneRecord>> = {
    positive: new Map(),
    negative: new Map()
  }
  readonly #labels: Record<CorridorSide, Rect[]> = {
    positive: [],
    negative: []
  }

  #minCross: number
  #maxCross: number

  constructor(isLR: boolean, bodyCrossStart: number, bodyCrossEnd: number, laneGap: number) {
    this.#isLR = isLR
    this.#bodyCrossStart = bodyCrossStart
    this.#bodyCrossEnd = bodyCrossEnd
    this.#laneGap = laneGap
    this.#minCross = bodyCrossStart
    this.#maxCross = bodyCrossEnd
  }

  get minCross(): number {
    return this.#minCross
  }

  get maxCross(): number {
    return this.#maxCross
  }

  load(side: CorridorSide): number {
    return this.#lanes[side].size
  }

  allocate(
    side: CorridorSide,
    spanA: number,
    spanB: number,
    labelPrimary: number,
    labelW: number,
    labelH: number
  ): CorridorAllocation {
    const start = Math.min(spanA, spanB)
    const end = Math.max(spanA, spanB)
    const sideLanes = this.#lanes[side]
    const sideLabels = this.#labels[side]

    const labelCrossHalf = (this.#isLR ? labelH : labelW) / 2
    const minOffset = Math.max(this.#laneGap, labelCrossHalf + 18)

    for (let lane = 1; lane <= MAX_LANES; lane++) {
      const offset = minOffset + (lane - 1) * this.#laneGap
      const coord =
        side === 'positive' ? this.#bodyCrossEnd + offset : this.#bodyCrossStart - offset

      const record = sideLanes.get(lane)
      if (record?.intervals.some((seg) => intervalsOverlap(seg.start, seg.end, start, end))) {
        continue
      }

      const labelBox: Rect = this.#isLR
        ? { x: labelPrimary - labelW / 2, y: coord - labelH / 2, width: labelW, height: labelH }
        : { x: coord - labelW / 2, y: labelPrimary - labelH / 2, width: labelW, height: labelH }

      // Prevent label-vs-label overlap AND new track line cutting through any placed label.
      if (
        sideLabels.some(
          (existing) =>
            boxesOverlap(existing, labelBox) ||
            lineHitsLabel(this.#isLR, coord, start, end, existing)
        )
      ) {
        continue
      }

      // Prevent the new label from covering any previously placed track's segment.
      let hitsPriorLine = false
      for (const prior of sideLanes.values()) {
        if (
          prior.intervals.some((seg) =>
            lineHitsLabel(this.#isLR, prior.coord, seg.start, seg.end, labelBox)
          )
        ) {
          hitsPriorLine = true
          break
        }
      }
      if (hitsPriorLine) continue

      if (record) record.intervals.push({ start, end })
      else sideLanes.set(lane, { coord, intervals: [{ start, end }] })
      sideLabels.push(labelBox)

      const outerCross =
        side === 'positive' ? coord + labelCrossHalf + 8 : coord - labelCrossHalf - 8
      if (outerCross > this.#maxCross) this.#maxCross = outerCross
      if (outerCross < this.#minCross) this.#minCross = outerCross

      return { side, lane, coord }
    }

    const fallbackLane = sideLanes.size + 1
    const offset = minOffset + (fallbackLane - 1) * this.#laneGap
    const coord = side === 'positive' ? this.#bodyCrossEnd + offset : this.#bodyCrossStart - offset
    return { side, lane: fallbackLane, coord }
  }
}
