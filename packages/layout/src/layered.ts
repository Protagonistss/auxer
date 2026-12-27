import type { Point, Rect } from '@auxer/core'

import type {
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
  /** Spacing between outer feedback/convergence lanes. Defaults to `40`. */
  feedbackLaneGap?: number
  /** Outer margin around the graph. Defaults to `{ x: 32, y: 32 }`. */
  padding?: Point
}

const DEFAULT_RANK_GAP = 96
const DEFAULT_NODE_GAP = 48
const DEFAULT_FEEDBACK_LANE_GAP = 40
const DEFAULT_PADDING: Point = { x: 32, y: 32 }
const DEFAULT_LABEL_WIDTH = 96
const DEFAULT_LABEL_HEIGHT = 28
const LABEL_PAD = 8

interface PreparedGraph {
  nodeById: Map<string, LayoutNodeInput>
  outgoing: Map<string, LayoutEdgeInput[]>
  incoming: Map<string, LayoutEdgeInput[]>
  roots: string[]
}

const boxesOverlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width + LABEL_PAD &&
  a.x + a.width + LABEL_PAD > b.x &&
  a.y < b.y + b.height + LABEL_PAD &&
  a.y + a.height + LABEL_PAD > b.y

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
  const multiGroups = findMultiSourceGroups(graph)
  const multiEdgeIds = new Set<string>()
  for (const list of multiGroups.values()) for (const edge of list) multiEdgeIds.add(edge.id)

  // Compute adaptive gap between consecutive layers based on forward edge label widths.
  const gaps: number[] = Array.from({ length: Math.max(0, layers.length - 1) }, () => rankGap)
  if (isLR) {
    for (const edge of graph.edges) {
      if (feedbackEdges.has(edge.id) || multiEdgeIds.has(edge.id) || !edge.labelWidth) continue
      const fromRank = ranks.get(edge.source)
      const toRank = ranks.get(edge.target)
      if (fromRank !== undefined && toRank === fromRank + 1) {
        gaps[fromRank] = Math.max(gaps[fromRank] ?? rankGap, edge.labelWidth + 32)
      }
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

  const layerCrossSize = layers.map((layer) => {
    if (layer.length === 0) return 0
    let total = 0
    for (const id of layer) {
      const node = prepared.nodeById.get(id)
      if (!node) continue
      total += isLR ? node.height : node.width
    }
    return total + nodeGap * (layer.length - 1)
  })

  let maxCross = 0
  for (const cross of layerCrossSize) if (cross > maxCross) maxCross = cross

  let cursorPrimary = isLR ? padding.x : padding.y
  for (let rank = 0; rank < layers.length; rank++) {
    const layer = layers[rank] as string[]
    const primarySize = layerPrimarySize[rank] ?? 0
    const crossSize = layerCrossSize[rank] ?? 0
    let cursorCross = (isLR ? padding.y : padding.x) + (maxCross - crossSize) / 2

    for (const id of layer) {
      const node = prepared.nodeById.get(id)
      if (!node) continue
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
        cursorCross += node.width + nodeGap
      }
    }

    cursorPrimary += primarySize + (gaps[rank] ?? 0)
  }

  // Outer routing corridor with 2D label collision avoidance for both multi-source groups and
  // feedback edges. Each label picks the shallowest lane that does not overlap any prior label.
  const bodyCrossEnd = (isLR ? padding.y : padding.x) + maxCross
  const placedLabels: Rect[] = []
  let maxLaneDepth = 0

  const allocateLane = (centerAlongPrimary: number, labelW: number, labelH: number): number => {
    for (let lane = 1; lane <= 64; lane++) {
      const laneCoord = bodyCrossEnd + lane * feedbackLaneGap
      const box: Rect = isLR
        ? {
            x: centerAlongPrimary - labelW / 2,
            y: laneCoord - labelH / 2,
            width: labelW,
            height: labelH
          }
        : {
            x: laneCoord - labelW / 2,
            y: centerAlongPrimary - labelH / 2,
            width: labelW,
            height: labelH
          }
      if (!placedLabels.some((existing) => boxesOverlap(existing, box))) {
        placedLabels.push(box)
        if (lane > maxLaneDepth) maxLaneDepth = lane
        return laneCoord
      }
    }
    maxLaneDepth++
    return bodyCrossEnd + maxLaneDepth * feedbackLaneGap
  }

  // 1. Multi-source convergence groups: route every source branch into one shared junction point.
  for (const groupEdges of multiGroups.values()) {
    const targetId = groupEdges[0]?.target as string
    const targetNode = prepared.nodeById.get(targetId)
    const targetPos = positions.get(targetId)
    if (!targetNode || !targetPos) continue

    const labelW = Math.max(DEFAULT_LABEL_WIDTH, ...groupEdges.map((e) => e.labelWidth ?? 0))
    const labelH = Math.max(DEFAULT_LABEL_HEIGHT, ...groupEdges.map((e) => e.labelHeight ?? 0))
    const targetCenterPrimary = isLR
      ? targetPos.x + targetNode.width / 2
      : targetPos.y + targetNode.height / 2
    const laneCoord = allocateLane(targetCenterPrimary, labelW, labelH)
    const junction: Point = isLR
      ? { x: targetCenterPrimary, y: laneCoord }
      : { x: laneCoord, y: targetCenterPrimary }

    for (const edge of groupEdges) {
      const sourceNode = prepared.nodeById.get(edge.source)
      const sourcePos = positions.get(edge.source)
      if (!sourceNode || !sourcePos) continue
      junctions.set(edge.id, junction)
      waypoints.set(
        edge.id,
        isLR
          ? [{ x: sourcePos.x + sourceNode.width / 2, y: laneCoord }]
          : [{ x: laneCoord, y: sourcePos.y + sourceNode.height / 2 }]
      )
    }
  }

  // 2. Single feedback edges: route through outer lanes with label collision avoidance.
  for (const edge of graph.edges) {
    if (!feedbackEdges.has(edge.id) || multiEdgeIds.has(edge.id)) continue
    const sourceNode = prepared.nodeById.get(edge.source)
    const targetNode = prepared.nodeById.get(edge.target)
    const sourcePos = positions.get(edge.source)
    const targetPos = positions.get(edge.target)
    if (!sourceNode || !targetNode || !sourcePos || !targetPos) continue

    const srcPrimary = isLR
      ? sourcePos.x + sourceNode.width / 2
      : sourcePos.y + sourceNode.height / 2
    const tgtPrimary = isLR
      ? targetPos.x + targetNode.width / 2
      : targetPos.y + targetNode.height / 2
    const midPrimary = (srcPrimary + tgtPrimary) / 2
    const laneCoord = allocateLane(
      midPrimary,
      edge.labelWidth ?? DEFAULT_LABEL_WIDTH,
      edge.labelHeight ?? DEFAULT_LABEL_HEIGHT
    )

    waypoints.set(
      edge.id,
      isLR
        ? [
            { x: srcPrimary, y: laneCoord },
            { x: tgtPrimary, y: laneCoord }
          ]
        : [
            { x: laneCoord, y: srcPrimary },
            { x: laneCoord, y: tgtPrimary }
          ]
    )
  }

  const outerExtra = maxLaneDepth > 0 ? maxLaneDepth * feedbackLaneGap + feedbackLaneGap * 0.6 : 0
  const bounds = isLR
    ? {
        width: cursorPrimary + padding.x,
        height: bodyCrossEnd + outerExtra + padding.y
      }
    : {
        width: bodyCrossEnd + outerExtra + padding.x,
        height: cursorPrimary + padding.y
      }

  return {
    direction,
    positions,
    waypoints,
    junctions,
    feedbackEdges,
    unreachable,
    bounds
  }
}

/**
 * Pure, DOM-free layered DAG / state-machine layout.
 *
 * - Detects cycle/feedback edges via DFS and routes them through outer lanes with 2D label
 *   collision avoidance.
 * - Converges multi-source edges sharing a `groupId` into one shared `junction` point.
 * - Assigns ranks by longest path from roots; unreachable nodes are grouped at the end.
 * - Reduces crossings with two-pass barycenter ordering.
 * - Supports responsive `'LR'` -> `'TB'` fallback when `autoSwitchWidth` is supplied.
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
