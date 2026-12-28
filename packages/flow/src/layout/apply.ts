import type { ApplyLayoutOptions, FlowEdge, FlowStore, Point } from '../core'
import { layeredLayout, type LayeredLayoutOptions } from './layered'
import type { LayoutEdgeInput, LayoutEngine, LayoutNodeInput, LayoutResult } from './types'

export interface LayoutStoreOptions<Options> extends ApplyLayoutOptions {
  engine: LayoutEngine<Options>
  options?: Options
}

export interface DefaultLayoutStoreOptions extends ApplyLayoutOptions {
  engine?: undefined
  options?: LayeredLayoutOptions
}

/** Length of the longest label line; 0 when the edge has no label at all. */
const widestLine = (edge: FlowEdge): number =>
  Math.max(edge.label?.length ?? 0, ...(edge.labelLines ?? []).map((line) => line.length))

export const extractLayoutGraph = (store: FlowStore) => {
  const nodes: LayoutNodeInput[] = Array.from(store.nodes.values(), (node) => ({
    id: node.id,
    width: node.width,
    height: node.height
  }))
  const edges: LayoutEdgeInput[] = Array.from(store.edges.values(), (edge) => ({
    id: edge.id,
    source: edge.source.node,
    target: edge.target.node,
    groupId: edge.groupId,
    // Detail lines can be longer than the action itself, so they widen the lane too.
    labelWidth: widestLine(edge) * 8 + 24 || undefined,
    labelHeight: edge.labelLines ? 22 + edge.labelLines.length * 14 : undefined
  }))
  return { nodes, edges }
}

/** Apply a precomputed `LayoutResult` (e.g. returned from a Web Worker) to a `FlowStore`. */
export const applyLayoutResult = (
  store: FlowStore,
  result: LayoutResult,
  { recordHistory = true }: Pick<ApplyLayoutOptions, 'recordHistory'> = {}
): void => {
  const waypointEntries: Array<readonly [string, Point[] | undefined]> = []
  const junctionEntries: Array<readonly [string, Point | undefined]> = []
  for (const edge of store.edges.values()) {
    waypointEntries.push([edge.id, result.waypoints.get(edge.id)])
    junctionEntries.push([edge.id, result.junctions.get(edge.id)])
  }
  store.applyLayout(result.positions, {
    waypoints: waypointEntries,
    junctions: junctionEntries,
    recordHistory
  })
}

/** Run a layout engine on a FlowStore and apply the resulting positions, waypoints & junctions in one transaction. */
export function layoutStore(store: FlowStore, config?: DefaultLayoutStoreOptions): LayoutResult
export function layoutStore<Options>(
  store: FlowStore,
  config: LayoutStoreOptions<Options>
): LayoutResult
export function layoutStore<Options>(
  store: FlowStore,
  config?: DefaultLayoutStoreOptions | LayoutStoreOptions<Options>
): LayoutResult {
  const graph = extractLayoutGraph(store)
  const result = config?.engine
    ? config.engine.run(graph, config.options)
    : layeredLayout.run(graph, config?.options)

  applyLayoutResult(store, result, { recordHistory: config?.recordHistory ?? true })
  return result
}
