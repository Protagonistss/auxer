import type { FlowStore } from '../store'
import type { FlowEdge, FlowNode, Point } from '../types'

export interface ClipboardSnapshot {
  nodes: FlowNode[]
  edges: FlowEdge[]
}

const DEFAULT_PASTE_STEP: Point = { x: 28, y: 28 }

const cloneNode = (node: FlowNode): FlowNode => {
  const copy: FlowNode = { ...node, position: { ...node.position } }
  if (node.data !== undefined) copy.data = { ...node.data }
  return copy
}

const cloneEdge = (edge: FlowEdge): FlowEdge => {
  const copy: FlowEdge = {
    ...edge,
    source: { ...edge.source },
    target: { ...edge.target }
  }
  if (edge.waypoints !== undefined) copy.waypoints = edge.waypoints.map((p) => ({ x: p.x, y: p.y }))
  if (edge.labelLines !== undefined) copy.labelLines = [...edge.labelLines]
  if (edge.junction !== undefined) copy.junction = { ...edge.junction }
  if (edge.data !== undefined) copy.data = { ...edge.data }
  return copy
}

/**
 * Pure, framework-agnostic subgraph clipboard. Copies selected nodes together with every edge
 * whose endpoints both belong to the selection, and pastes them with fresh ids in one undoable
 * transaction.
 */
export class FlowClipboard {
  #snapshot: ClipboardSnapshot | null = null
  #pasteCount = 0

  get hasContent(): boolean {
    return this.#snapshot !== null && this.#snapshot.nodes.length > 0
  }

  /** Capture the selected subgraph from `store`. Returns `null` when no nodes are selected. */
  copySelection(store: FlowStore): ClipboardSnapshot | null {
    const selectedNodes = new Set<string>()
    const nodes: FlowNode[] = []
    for (const id of store.selection) {
      const node = store.getNode(id)
      if (!node) continue
      selectedNodes.add(id)
      nodes.push(cloneNode(node))
    }
    if (nodes.length === 0) return null

    const edges: FlowEdge[] = []
    for (const edge of store.edges.values()) {
      if (selectedNodes.has(edge.source.node) && selectedNodes.has(edge.target.node)) {
        edges.push(cloneEdge(edge))
      }
    }

    this.#snapshot = { nodes, edges }
    this.#pasteCount = 0
    return this.#snapshot
  }

  /** Paste the last copied subgraph into `store` and select the newly created nodes & edges. */
  paste(store: FlowStore, step: Point = DEFAULT_PASTE_STEP): string[] {
    if (!this.#snapshot || this.#snapshot.nodes.length === 0) return []
    this.#pasteCount++
    const offset: Point = {
      x: step.x * this.#pasteCount,
      y: step.y * this.#pasteCount
    }
    return pasteSnapshot(store, this.#snapshot, offset)
  }

  /** Copy and immediately paste the current selection in one undoable transaction. */
  duplicateSelection(store: FlowStore, offset: Point = DEFAULT_PASTE_STEP): string[] {
    const snapshot = this.copySelection(store)
    if (!snapshot) return []
    this.#pasteCount = 1
    return pasteSnapshot(store, snapshot, offset)
  }

  clear(): void {
    this.#snapshot = null
    this.#pasteCount = 0
  }
}

const pasteSnapshot = (store: FlowStore, snapshot: ClipboardSnapshot, offset: Point): string[] =>
  store.transaction(() => {
    const idMap = new Map<string, string>()
    const createdIds: string[] = []

    for (const source of snapshot.nodes) {
      const created = store.addNode({
        type: source.type,
        label: source.label,
        width: source.width,
        height: source.height,
        position: { x: source.position.x + offset.x, y: source.position.y + offset.y },
        data: source.data,
        draggable: source.draggable,
        selectable: source.selectable,
        resizable: source.resizable
      })
      idMap.set(source.id, created.id)
      createdIds.push(created.id)
    }

    for (const source of snapshot.edges) {
      const sourceNode = idMap.get(source.source.node)
      const targetNode = idMap.get(source.target.node)
      if (!sourceNode || !targetNode) continue
      const created = store.addEdge({
        source: { node: sourceNode, port: source.source.port },
        target: { node: targetNode, port: source.target.port },
        router: source.router,
        label: source.label,
        labelLines: source.labelLines,
        waypoints: source.waypoints?.map((p) => ({ x: p.x + offset.x, y: p.y + offset.y })),
        junction: source.junction
          ? { x: source.junction.x + offset.x, y: source.junction.y + offset.y }
          : undefined,
        groupId: source.groupId,
        cornerRadius: source.cornerRadius,
        data: source.data
      })
      createdIds.push(created.id)
    }

    store.setSelection(createdIds)
    return createdIds
  })
