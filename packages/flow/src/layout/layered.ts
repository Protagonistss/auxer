import type { Point } from '../core'
import { CorridorAllocator } from './corridor'
import type {
  CorridorSide,
  LayoutDirection,
  LayoutEdgeInput,
  LayoutEngine,
  LayoutGraph,
  LayoutNodeInput,
  LayoutResult
} from './types'

export interface LayeredLayoutOptions {
  /** Flow direction. Defaults to `'TB'`. */
  direction?: LayoutDirection
  /** Optional container width; when `direction` is `'LR'` and layout overflows it, switches to `'TB'`. */
  autoSwitchWidth?: number
  /** Starting node ids (e.g. initial state). Defaults to nodes with zero in-degree. */
  rootIds?: readonly string[]
  /** Spacing between consecutive layers along the flow axis. Defaults to `96`. */
  rankGap?: number
  /** Spacing between siblings within the same layer. Defaults to `48`. */
  nodeGap?: number
  /** Spacing between outer feedback/skip/convergence lanes. Defaults to `44`. */
  feedbackLaneGap?: number
  /** Outer margin around the graph. Defaults to `{ x: 32, y: 32 }`. */
  padding?: Point
}

const DEFAULT_RANK_GAP = 96
const DEFAULT_NODE_GAP = 48
const DEFAULT_FEEDBACK_LANE_GAP = 44
const DEFAULT_PADDING: Point = { x: 32, y: 32 }
const DEFAULT_LABEL_WIDTH = 96
const DEFAULT_LABEL_HEIGHT = 28

interface PreparedGraph {
  nodeById: Map<string, LayoutNodeInput>
  outgoing: Map<string, LayoutEdgeInput[]>
  incoming: Map<string, LayoutEdgeInput[]>
  roots: string[]
}

const prepare = (graph: LayoutGraph, rootIds?: readonly string[]): PreparedGraph => {
  const nodeById = new Map<string, LayoutNodeInput>()
  const outgoing = new Map<string, LayoutEdgeInput[]>()
  const incoming = new Map<string, LayoutEdgeInput[]>()

  for (const node of graph.nodes) {
    nodeById.set(node.id, node)
    outgoing.set(node.id, [])
    incoming.set(node.id, [])
  }

  for (const edge of graph.edges) {
    if (!nodeById.has(edge.source) || !nodeById.has(edge.target)) continue
    outgoing.get(edge.source)?.push(edge)
    incoming.get(edge.target)?.push(edge)
  }

  const roots: string[] = []
  if (rootIds && rootIds.length > 0) {
    for (const id of rootIds) if (nodeById.has(id)) roots.push(id)
  }
  if (roots.length === 0) {
    for (const node of graph.nodes) {
      if ((incoming.get(node.id)?.length ?? 0) === 0) roots.push(node.id)
    }
  }
  if (roots.length === 0 && graph.nodes.length > 0) {
    roots.push((graph.nodes[0] as LayoutNodeInput).id)
  }

  return { nodeById, outgoing, incoming, roots }
}

/** Detect back edges via DFS starting from the chosen roots. */
const classifyEdges = (
  graph: LayoutGraph,
  prepared: PreparedGraph
): { feedbackEdges: Set<string>; reachable: Set<string> } => {
  const feedbackEdges = new Set<string>()
  const visiting = new Set<string>()
  const visited = new Set<string>()
  const reachable = new Set<string>()

  const dfs = (id: string, markReachable: boolean) => {
    visiting.add(id)
    visited.add(id)
    if (markReachable) reachable.add(id)

    for (const edge of prepared.outgoing.get(id) ?? []) {
      if (visiting.has(edge.target)) {
        feedbackEdges.add(edge.id)
      } else if (!visited.has(edge.target)) {
        dfs(edge.target, markReachable)
      }
    }

    visiting.delete(id)
  }

  for (const root of prepared.roots) {
    if (!visited.has(root)) dfs(root, true)
  }
  for (const node of graph.nodes) {
    if (!visited.has(node.id)) dfs(node.id, false)
  }

  return { feedbackEdges, reachable }
}

/** Assign each reachable node to its longest-path rank; place unreachable nodes in a trailing rank. */
const assignRanks = (
  graph: LayoutGraph,
  feedbackEdges: Set<string>,
  reachable: Set<string>
): { ranks: Map<string, number>; unreachable: string[] } => {
  const ranks = new Map<string, number>()
  const inDegree = new Map<string, number>()
  const dagOut = new Map<string, string[]>()

  for (const node of graph.nodes) {
    if (!reachable.has(node.id)) continue
    ranks.set(node.id, 0)
    inDegree.set(node.id, 0)
    dagOut.set(node.id, [])
  }

  for (const edge of graph.edges) {
    if (feedbackEdges.has(edge.id)) continue
    if (!reachable.has(edge.source) || !reachable.has(edge.target)) continue
    dagOut.get(edge.source)?.push(edge.target)
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1)
  }

  const queue: string[] = []
  for (const [id, deg] of inDegree) if (deg === 0) queue.push(id)

  let head = 0
  while (head < queue.length) {
    const current = queue[head++] as string
    const currentRank = ranks.get(current) ?? 0
    for (const next of dagOut.get(current) ?? []) {
      const candidate = currentRank + 1
      if (candidate > (ranks.get(next) ?? 0)) ranks.set(next, candidate)
      const remaining = (inDegree.get(next) ?? 1) - 1
      inDegree.set(next, remaining)
      if (remaining === 0) queue.push(next)
    }
  }

  let maxRank = 0
  for (const rank of ranks.values()) if (rank > maxRank) maxRank = rank

  const unreachable: string[] = []
  for (const node of graph.nodes) {
    if (!reachable.has(node.id)) {
      unreachable.push(node.id)
      ranks.set(node.id, maxRank + 1)
    }
  }

  return { ranks, unreachable }
}

/** Order nodes inside each rank using two passes of barycenter sorting to reduce edge crossings. */
const orderLayers = (
  graph: LayoutGraph,
  prepared: PreparedGraph,
  ranks: Map<string, number>,
  feedbackEdges: Set<string>
): string[][] => {
  let maxRank = 0
  for (const rank of ranks.values()) if (rank > maxRank) maxRank = rank

  const layers: string[][] = Array.from({ length: maxRank + 1 }, () => [])
  for (const node of graph.nodes) {
    const rank = ranks.get(node.id) ?? 0
    layers[rank]?.push(node.id)
  }

  const indexOf = () => {
    const map = new Map<string, number>()
    for (const layer of layers) {
      for (let index = 0; index < layer.length; index++) map.set(layer[index] as string, index)
    }
    return map
  }

  const barycenter = (
    id: string,
    edges: readonly LayoutEdgeInput[],
    pick: 'source' | 'target',
    order: Map<string, number>
  ): number => {
    let sum = 0
    let count = 0
    for (const edge of edges) {
      if (feedbackEdges.has(edge.id)) continue
      const idx = order.get(edge[pick])
      if (idx !== undefined) {
        sum += idx
        count++
      }
    }
    return count > 0 ? sum / count : (order.get(id) ?? 0)
  }

  for (let pass = 0; pass < 2; pass++) {
    let order = indexOf()
    for (let rank = 1; rank < layers.length; rank++) {
      const layer = layers[rank] as string[]
      const scores = new Map<string, number>()
      for (const id of layer) {
        scores.set(id, barycenter(id, prepared.incoming.get(id) ?? [], 'source', order))
      }
      layer.sort((a, b) => (scores.get(a) ?? 0) - (scores.get(b) ?? 0))
      order = indexOf()
    }

    for (let rank = layers.length - 2; rank >= 0; rank--) {
      const layer = layers[rank] as string[]
      const scores = new Map<string, number>()
      for (const id of layer) {
        scores.set(id, barycenter(id, prepared.outgoing.get(id) ?? [], 'target', order))
      }
      layer.sort((a, b) => (scores.get(a) ?? 0) - (scores.get(b) ?? 0))
      order = indexOf()
    }
  }

  return layers
}

/** Identify multi-source edge groups sharing a `groupId` and a common target node. */
const findMultiSourceGroups = (graph: LayoutGraph): Map<string, LayoutEdgeInput[]> => {
  const byGroup = new Map<string, LayoutEdgeInput[]>()
  for (const edge of graph.edges) {
    if (!edge.groupId) continue
    let list = byGroup.get(edge.groupId)
    if (!list) byGroup.set(edge.groupId, (list = []))
    list.push(edge)
  }
  const multi = new Map<string, LayoutEdgeInput[]>()
  for (const [groupId, list] of byGroup) {
    if (list.length < 2) continue
    const target = list[0]?.target
    if (list.every((edge) => edge.target === target)) multi.set(groupId, list)
  }
  return multi
}

interface RankSpan {
  start: number
  end: number
}

const place = (
  graph: LayoutGraph,
  prepared: PreparedGraph,
  layers: string[][],
  ranks: Map<string, number>,
  feedbackEdges: Set<string>,
  unreachable: string[],
  direction: LayoutDirection,
  rankGap: number,
  nodeGap: number,
  feedbackLaneGap: number,
  padding: Point
): LayoutResult => {
  const isLR = direction === 'LR'
  const positions = new Map<string, Point>()
  const waypoints = new Map<string, Point[]>()
  const junctions = new Map<string, Point>()
  const skipEdges = new Set<string>()
  const corridorSides = new Map<string, CorridorSide>()
  const multiGroups = findMultiSourceGroups(graph)
  const multiEdgeIds = new Set<string>()
  for (const list of multiGroups.values()) for (const edge of list) multiEdgeIds.add(edge.id)

  // Identify forward edges that skip one or more intermediate ranks (or connect same-rank peers).
  for (const edge of graph.edges) {
    if (feedbackEdges.has(edge.id) || multiEdgeIds.has(edge.id)) continue
    const fromRank = ranks.get(edge.source)
    const toRank = ranks.get(edge.target)
    if (
      fromRank !== undefined &&
      toRank !== undefined &&
      (toRank > fromRank + 1 || toRank === fromRank)
    ) {
      skipEdges.add(edge.id)
    }
  }

  // Adaptive gap between consecutive ranks: expand for label width in LR AND label height in TB.
  const gaps: number[] = Array.from({ length: Math.max(0, layers.length - 1) }, () => rankGap)
  for (const edge of graph.edges) {
    if (feedbackEdges.has(edge.id) || multiEdgeIds.has(edge.id) || skipEdges.has(edge.id)) continue
    const fromRank = ranks.get(edge.source)
    const toRank = ranks.get(edge.target)
    if (fromRank !== undefined && toRank === fromRank + 1) {
      const needed = isLR
        ? edge.labelWidth
          ? edge.labelWidth + 36
          : 0
        : edge.labelHeight
          ? edge.labelHeight + 44
          : 0
      if (needed > 0) gaps[fromRank] = Math.max(gaps[fromRank] ?? rankGap, needed)
    }
  }

  const layerPrimarySize = layers.map((layer) => {
    let max = 0
    for (const id of layer) {
      const node = prepared.nodeById.get(id)
      if (!node) continue
      max = Math.max(max, isLR ? node.width : node.height)
    }
    return max
  })

  const layerCrossGap = layers.map((layer, rank) => {
    if (isLR || layer.length <= 1 || rank === 0) return nodeGap
    // In TB mode, fan-out edges into sibling nodes carry centered labels midway between ranks;
    // ensure siblings sit far enough apart that adjacent branch labels never collide.
    let maxLabelW = 0
    for (const id of layer) {
      for (const edge of prepared.incoming.get(id) ?? []) {
        if (feedbackEdges.has(edge.id) || skipEdges.has(edge.id) || multiEdgeIds.has(edge.id))
          continue
        if (edge.labelWidth && edge.labelWidth > maxLabelW) maxLabelW = edge.labelWidth
      }
    }
    return maxLabelW > 0 ? Math.max(nodeGap, Math.ceil(maxLabelW * 0.7)) : nodeGap
  })

  const layerCrossSize = layers.map((layer, rank) => {
    if (layer.length === 0) return 0
    const gap = layerCrossGap[rank] ?? nodeGap
    let total = 0
    for (const id of layer) {
      const node = prepared.nodeById.get(id)
      if (!node) continue
      total += isLR ? node.height : node.width
    }
    return total + gap * (layer.length - 1)
  })

  let maxCross = 0
  for (const cross of layerCrossSize) if (cross > maxCross) maxCross = cross

  const bodyCrossStart = isLR ? padding.y : padding.x
  const bodyCrossEnd = bodyCrossStart + maxCross
  const rankSpans: RankSpan[] = []
  const layerOrder = new Map<string, { rank: number; index: number; length: number }>()

  let cursorPrimary = isLR ? padding.x : padding.y
  for (let rank = 0; rank < layers.length; rank++) {
    const layer = layers[rank] as string[]
    const primarySize = layerPrimarySize[rank] ?? 0
    const crossSize = layerCrossSize[rank] ?? 0
    rankSpans.push({ start: cursorPrimary, end: cursorPrimary + primarySize })
    let cursorCross = bodyCrossStart + (maxCross - crossSize) / 2

    for (let index = 0; index < layer.length; index++) {
      const id = layer[index] as string
      const node = prepared.nodeById.get(id)
      if (!node) continue
      layerOrder.set(id, { rank, index, length: layer.length })
      if (isLR) {
        positions.set(id, {
          x: cursorPrimary + (primarySize - node.width) / 2,
          y: cursorCross
        })
        cursorCross += node.height + nodeGap
      } else {
        positions.set(id, {
          x: cursorCross,
          y: cursorPrimary + (primarySize - node.height) / 2
        })
        cursorCross += node.width + (layerCrossGap[rank] ?? nodeGap)
      }
    }

    cursorPrimary += primarySize + (gaps[rank] ?? 0)
  }

  /** True when `nodeId` sits on the outer edge of its rank on `side` (no sibling blocks a straight exit). */
  const isClearOnSide = (nodeId: string, side: CorridorSide): boolean => {
    const info = layerOrder.get(nodeId)
    if (!info || info.length <= 1) return true
    return side === 'positive' ? info.index === info.length - 1 : info.index === 0
  }

  /** Safe primary-axis gap coordinate just before or after a node's rank for unobstructed lateral escapes. */
  const gapAfterRank = (rank: number): number => {
    const span = rankSpans[rank]
    const next = rankSpans[rank + 1]
    if (!span) return 0
    return next ? (span.end + next.start) / 2 : span.end + rankGap * 0.4
  }

  const gapBeforeRank = (rank: number): number => {
    const span = rankSpans[rank]
    const prev = rankSpans[rank - 1]
    if (!span) return 0
    return prev ? (prev.end + span.start) / 2 : span.start - rankGap * 0.4
  }

  const nodePrimaryCenter = (id: string): number => {
    const node = prepared.nodeById.get(id)
    const pos = positions.get(id)
    if (!node || !pos) return 0
    return isLR ? pos.x + node.width / 2 : pos.y + node.height / 2
  }

  const nodeCrossCenter = (id: string): number => {
    const node = prepared.nodeById.get(id)
    const pos = positions.get(id)
    if (!node || !pos) return 0
    return isLR ? pos.y + node.height / 2 : pos.x + node.width / 2
  }

  const toPoint = (primary: number, cross: number): Point =>
    isLR ? { x: primary, y: cross } : { x: cross, y: primary }

  /**
   * Build obstacle-free waypoints connecting `sourceId` to `targetId` via an outer corridor at
   * `laneCoord` on `side`. If either endpoint is buried between siblings in its rank, route out
   * through the adjacent inter-rank gap so the polyline never crosses a sibling node.
   */
  const buildCorridorWaypoints = (
    sourceId: string,
    targetId: string,
    side: CorridorSide,
    laneCoord: number,
    isForward: boolean
  ): Point[] => {
    const srcRank = ranks.get(sourceId) ?? 0
    const tgtRank = ranks.get(targetId) ?? 0
    const srcPrimary = nodePrimaryCenter(sourceId)
    const tgtPrimary = nodePrimaryCenter(targetId)
    const srcClear = isClearOnSide(sourceId, side)
    const tgtClear = isClearOnSide(targetId, side)

    const points: Point[] = []
    if (srcClear) {
      points.push(toPoint(srcPrimary, laneCoord))
    } else {
      const escapeP = isForward ? gapAfterRank(srcRank) : gapAfterRank(srcRank)
      points.push(toPoint(escapeP, nodeCrossCenter(sourceId)))
      points.push(toPoint(escapeP, laneCoord))
    }

    if (tgtClear) {
      points.push(toPoint(tgtPrimary, laneCoord))
    } else {
      const enterP = isForward ? gapBeforeRank(tgtRank) : gapBeforeRank(tgtRank)
      points.push(toPoint(enterP, laneCoord))
      points.push(toPoint(enterP, nodeCrossCenter(targetId)))
    }
    return points
  }

  const corridor = new CorridorAllocator(isLR, bodyCrossStart, bodyCrossEnd, feedbackLaneGap)

  const pickCorridorSide = (
    sourceId: string,
    targetId: string,
    preferred: CorridorSide
  ): CorridorSide => {
    const other: CorridorSide = preferred === 'positive' ? 'negative' : 'positive'
    const prefClear = isClearOnSide(sourceId, preferred) && isClearOnSide(targetId, preferred)
    const otherClear = isClearOnSide(sourceId, other) && isClearOnSide(targetId, other)
    if (prefClear) return preferred
    if (otherClear) return other
    return preferred
  }

  // 1. Multi-source convergence groups.
  for (const groupEdges of multiGroups.values()) {
    const targetId = groupEdges[0]?.target as string
    const targetNode = prepared.nodeById.get(targetId)
    const targetPos = positions.get(targetId)
    if (!targetNode || !targetPos) continue

    const targetRank = ranks.get(targetId) ?? 0
    const allAdjacentForward = groupEdges.every(
      (edge) => !feedbackEdges.has(edge.id) && (ranks.get(edge.source) ?? -2) === targetRank - 1
    )

    if (allAdjacentForward && targetRank > 0) {
      // Adjacent forward fan-in: converge cleanly in the inter-rank gap right ahead of the target.
      const gapP = gapBeforeRank(targetRank)
      const junction = toPoint(gapP, nodeCrossCenter(targetId))
      for (const edge of groupEdges) {
        junctions.set(edge.id, junction)
        waypoints.set(edge.id, [toPoint(gapP, nodeCrossCenter(edge.source))])
      }
      continue
    }

    // Cross-rank or feedback multi-source group: route through the positive outer corridor.
    const side: CorridorSide = 'positive'
    const labelW = Math.max(DEFAULT_LABEL_WIDTH, ...groupEdges.map((e) => e.labelWidth ?? 0))
    const labelH = Math.max(DEFAULT_LABEL_HEIGHT, ...groupEdges.map((e) => e.labelHeight ?? 0))
    const primaries = [
      nodePrimaryCenter(targetId),
      ...groupEdges.map((e) => nodePrimaryCenter(e.source))
    ]
    const spanMin = Math.min(...primaries)
    const spanMax = Math.max(...primaries)
    const targetPrimary = nodePrimaryCenter(targetId)
    const { coord: laneCoord } = corridor.allocate(
      side,
      spanMin,
      spanMax,
      targetPrimary,
      labelW,
      labelH
    )
    const junction = toPoint(targetPrimary, laneCoord)

    for (const edge of groupEdges) {
      const srcRank = ranks.get(edge.source) ?? 0
      const srcClear = isClearOnSide(edge.source, side)
      corridorSides.set(edge.id, side)
      junctions.set(edge.id, junction)
      if (srcClear) {
        waypoints.set(edge.id, [toPoint(nodePrimaryCenter(edge.source), laneCoord)])
      } else {
        const escapeP = gapAfterRank(srcRank)
        waypoints.set(edge.id, [
          toPoint(escapeP, nodeCrossCenter(edge.source)),
          toPoint(escapeP, laneCoord)
        ])
      }
    }
  }

  // 2. Collect all single outer-corridor edges (skip edges + feedback edges) and allocate shortest
  //    spans first so inner/outer tracks nest like concentric arches with zero crossings.
  interface CorridorEdgeTask {
    edge: LayoutEdgeInput
    isForward: boolean
    side: CorridorSide
    span: number
    srcPrimary: number
    tgtPrimary: number
  }

  const tasks: CorridorEdgeTask[] = []
  for (const edge of graph.edges) {
    if (multiEdgeIds.has(edge.id)) continue
    const isFeedback = feedbackEdges.has(edge.id)
    const isSkip = skipEdges.has(edge.id)
    if (!isFeedback && !isSkip) continue
    if (!positions.has(edge.source) || !positions.has(edge.target)) continue

    const srcPrimary = nodePrimaryCenter(edge.source)
    const tgtPrimary = nodePrimaryCenter(edge.target)
    const preferred: CorridorSide = isSkip ? 'negative' : 'positive'
    const side = pickCorridorSide(edge.source, edge.target, preferred)
    tasks.push({
      edge,
      isForward: isSkip,
      side,
      span: Math.abs(tgtPrimary - srcPrimary),
      srcPrimary,
      tgtPrimary
    })
  }

  tasks.sort((a, b) => a.span - b.span || a.edge.id.localeCompare(b.edge.id))

  for (const task of tasks) {
    const { edge, isForward, side, srcPrimary, tgtPrimary } = task
    const midPrimary = (srcPrimary + tgtPrimary) / 2
    const { coord: laneCoord } = corridor.allocate(
      side,
      srcPrimary,
      tgtPrimary,
      midPrimary,
      edge.labelWidth ?? DEFAULT_LABEL_WIDTH,
      edge.labelHeight ?? DEFAULT_LABEL_HEIGHT
    )
    corridorSides.set(edge.id, side)
    waypoints.set(
      edge.id,
      buildCorridorWaypoints(edge.source, edge.target, side, laneCoord, isForward)
    )
  }

  // Normalize coordinates if negative-side corridors pushed content below the initial padding.
  const crossPadding = isLR ? padding.y : padding.x
  const primaryPadding = isLR ? padding.x : padding.y
  const shiftCross = corridor.minCross < crossPadding ? crossPadding - corridor.minCross : 0
  if (shiftCross > 0) {
    const shiftPoint = (point: Point): Point =>
      isLR ? { x: point.x, y: point.y + shiftCross } : { x: point.x + shiftCross, y: point.y }
    for (const [id, pos] of positions) positions.set(id, shiftPoint(pos))
    for (const [id, pts] of waypoints) waypoints.set(id, pts.map(shiftPoint))
    for (const [id, pt] of junctions) junctions.set(id, shiftPoint(pt))
  }

  let maxPrimary = cursorPrimary
  for (const pts of waypoints.values()) {
    for (const pt of pts) {
      const p = isLR ? pt.x : pt.y
      if (p > maxPrimary) maxPrimary = p
    }
  }
  for (const pt of junctions.values()) {
    const p = isLR ? pt.x : pt.y
    if (p > maxPrimary) maxPrimary = p
  }

  const totalCross = corridor.maxCross + shiftCross + crossPadding
  const bounds = isLR
    ? { width: maxPrimary + primaryPadding, height: totalCross }
    : { width: totalCross, height: maxPrimary + primaryPadding }

  return {
    direction,
    positions,
    waypoints,
    junctions,
    feedbackEdges,
    skipEdges,
    corridorSides,
    unreachable,
    bounds
  }
}

/**
 * Pure, DOM-free layered DAG / state-machine layout.
 *
 * - Detects cycle/feedback edges via DFS and forward skip edges spanning multiple ranks.
 * - Routes corridor edges with interval packing + 2D label collision avoidance (shortest spans
 *   innermost for nested arch separation).
 * - Adapts inter-rank spacing for edge labels in both `'LR'` (width) and `'TB'` (height).
 * - Converges multi-source edges sharing a `groupId` into one shared `junction` point.
 * - Supports a responsive `'LR'` to `'TB'` fallback when `autoSwitchWidth` is supplied.
 */
export const computeLayeredLayout = (
  graph: LayoutGraph,
  options: LayeredLayoutOptions = {}
): LayoutResult => {
  const direction = options.direction ?? 'TB'
  const rankGap = options.rankGap ?? DEFAULT_RANK_GAP
  const nodeGap = options.nodeGap ?? DEFAULT_NODE_GAP
  const feedbackLaneGap = options.feedbackLaneGap ?? DEFAULT_FEEDBACK_LANE_GAP
  const padding = options.padding ?? DEFAULT_PADDING

  if (graph.nodes.length === 0) {
    return {
      direction,
      positions: new Map(),
      waypoints: new Map(),
      junctions: new Map(),
      feedbackEdges: new Set(),
      skipEdges: new Set(),
      corridorSides: new Map(),
      unreachable: [],
      bounds: { width: 0, height: 0 }
    }
  }

  const prepared = prepare(graph, options.rootIds)
  const { feedbackEdges, reachable } = classifyEdges(graph, prepared)
  const { ranks, unreachable } = assignRanks(graph, feedbackEdges, reachable)
  const layers = orderLayers(graph, prepared, ranks, feedbackEdges)

  const primary = place(
    graph,
    prepared,
    layers,
    ranks,
    feedbackEdges,
    unreachable,
    direction,
    rankGap,
    nodeGap,
    feedbackLaneGap,
    padding
  )

  if (
    direction === 'LR' &&
    options.autoSwitchWidth !== undefined &&
    primary.bounds.width > options.autoSwitchWidth
  ) {
    return place(
      graph,
      prepared,
      layers,
      ranks,
      feedbackEdges,
      unreachable,
      'TB',
      rankGap,
      nodeGap,
      feedbackLaneGap,
      padding
    )
  }

  return primary
}

export const layeredLayout: LayoutEngine<LayeredLayoutOptions> = {
  name: 'layered',
  run: computeLayeredLayout
}
