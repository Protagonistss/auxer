import { createId } from './id'
import { defaultNodeTypes } from './node-types'
import type { FlowDocument, FlowEdge, FlowNode } from './types'

export interface RandomFlowOptions {
  /** Rows of the diagram. The first row holds the starts, the last the ends. */
  layers?: number
  /** Nodes per row. */
  columns?: number
  seed?: number
  /** Chance that a node is wired to one node of the next row. */
  connectProbability?: number
}

/** Small deterministic PRNG, so a benchmark always shows the very same diagram. */
const mulberry32 = (seed: number): (() => number) => {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const SIZES = new Map(defaultNodeTypes.map((definition) => [definition.type, definition]))

/** A layered diagram with `layers * columns` nodes, laid out on a jittered grid. */
export const createRandomFlow = ({
  layers = 100,
  columns = 100,
  seed = 7,
  connectProbability = 0.5
}: RandomFlowOptions = {}): FlowDocument => {
  const random = mulberry32(seed)
  const pitchX = 220
  const pitchY = 140

  const nodes: FlowNode[] = []
  const grid: string[][] = []
  for (let layer = 0; layer < layers; layer++) {
    const row: string[] = []
    for (let column = 0; column < columns; column++) {
      const type =
        layer === 0 ? 'start' : layer === layers - 1 ? 'end' : random() < 0.15 ? 'decision' : 'step'
      const definition = SIZES.get(type) as { width: number; height: number; label: string }
      const id = createId('n')
      row.push(id)
      nodes.push({
        id,
        type,
        label: `${definition.label} ${layer + 1}-${column + 1}`,
        position: { x: column * pitchX + random() * 40, y: layer * pitchY + random() * 30 },
        width: definition.width,
        height: definition.height
      })
    }
    grid.push(row)
  }

  const edges: FlowEdge[] = []
  for (let layer = 0; layer < layers - 1; layer++) {
    for (const id of grid[layer]) {
      if (random() >= connectProbability) continue
      const nextRow = grid[layer + 1]
      edges.push({
        id: createId('e'),
        source: { node: id, port: 'out' },
        target: { node: nextRow[Math.floor(random() * nextRow.length)], port: 'in' },
        router: 'bezier'
      })
    }
  }

  return { version: 1, nodes, edges, viewport: { x: 0, y: 0, zoom: 0.5 } }
}
