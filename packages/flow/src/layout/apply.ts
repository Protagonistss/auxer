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

const estimateWidth = (text: string, fontSize: number): number => {
  let ems = 0
  for (const char of text) ems += (char.codePointAt(0) ?? 0) > 0x2e7f ? 1 : 0.6
  return Math.ceil(ems * fontSize)
}

const estimateEdgeLabelWidth = (edge: FlowEdge): number | undefined => {
  const titleW = edge.label ? estimateWidth(edge.label, 11) : 0
  const detailW = (edge.labelLines ?? []).reduce(
    (max, line) => Math.max(max, estimateWidth(line, 10)),
    0
  )
  const width = Math.max(titleW, detailW)
  return width > 0 ? Math.max(36, width + 18) : undefined
}

const estimateEdgeLabelHeight = (edge: FlowEdge): number | undefined => {
  const lines = (edge.label ? 1 : 0) + (edge.labelLines?.length ?? 0)
  return lines > 0 ? lines * 14 + 10 : undefined
}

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
    labelWidth: estimateEdgeLabelWidth(edge),
    labelHeight: estimateEdgeLabelHeight(edge)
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
