import { computeEdgeGeometry, type EdgeGeometry, type PortAnchor } from './geometry/edge'
import { nodeRect, portAnchor } from './geometry/node'
import { createId } from './id'
import { fitViewport, panViewport, zoomViewport } from './math/viewport'
import { NodeTypeRegistry } from './node-types'
import { Quadtree } from './spatial/quadtree'
import type {
  EdgeEndpoint,
  EdgeRouter,
  FlowDocument,
  FlowEdge,
  FlowNode,
  NodeTypeDefinition,
  Point,
  PortDefinition,
  Rect,
  Size,
  Viewport
} from './types'

export type Hover =
  | { kind: 'node'; id: string }
  | { kind: 'edge'; id: string }
  | { kind: 'port'; node: string; port: string }
  | null

export type ChangeType =
  | 'document'
  | 'nodes'
  | 'edges'
  | 'selection'
  | 'history'
  | 'viewport'
  | 'hover'

/** Emitted after a transaction. `ids` lists the affected entities for `nodes` and `edges`. */
export interface Change {
  type: ChangeType
  ids?: readonly string[]
}

export type Listener = (change: Change) => void

export interface NodeInput {
  type: string
  position: Point
  label?: string
  width?: number
  height?: number
  /** Defaults to a generated id. Pass one to restore a node exactly. */
  id?: string
}

export interface EdgeInput {
  source: EdgeEndpoint
  target: EdgeEndpoint
  router?: EdgeRouter
  /** Defaults to a generated id. Pass one to restore an edge exactly. */
  id?: string
}

export type NodePatch = Partial<Pick<FlowNode, 'label' | 'position' | 'width' | 'height'>>

export interface FlowStoreOptions {
  nodeTypes?: NodeTypeRegistry
  historyLimit?: number
  viewport?: Viewport
}

interface Transaction {
  inverses: (() => void)[]
  touched: Set<string>
  changes: Set<ChangeType>
  nodeIds: Set<string>
  edgeIds: Set<string>
}

interface HistoryEntry {
  actions: (() => void)[]
}

const CHANGE_ORDER: readonly ChangeType[] = [
  'document',
  'nodes',
  'edges',
  'selection',
  'history',
  'viewport',
  'hover'
]

/** The world is unbounded in principle; the index covers a generous fixed area. */
const WORLD: Rect = { x: -1_000_000, y: -1_000_000, width: 2_000_000, height: 2_000_000 }

const sameEndpoints = (a: EdgeEndpoint, b: EdgeEndpoint): boolean =>
  a.node === b.node && a.port === b.port

/**
 * The single source of truth of a diagram. It knows nothing about rendering or the DOM, so it can
 * live in a worker and be driven by any UI framework.
 *
 * Every mutation runs in a transaction and records how to undo itself. Mutations made outside
 * `begin()`/`commit()` get an implicit transaction of their own.
 */
export class FlowStore {
  readonly nodes = new Map<string, FlowNode>()
  readonly edges = new Map<string, FlowEdge>()
  /** Ids of the selected nodes and edges. Selection is never part of the history. */
  readonly selection = new Set<string>()
  readonly nodeTypes: NodeTypeRegistry
  viewport: Viewport
  hover: Hover = null

  readonly #historyLimit: number
  #undoStack: HistoryEntry[] = []
  #redoStack: HistoryEntry[] = []
  #depth = 0
  #tx: Transaction | null = null
  #listeners = new Set<Listener>()
  #index = new Quadtree(WORLD)
  #indexDirty = false
  #contentBounds: Rect | null = null
  #geometryVersion = 0
  #edgeGeometry = new Map<string, { version: number; geometry: EdgeGeometry }>()
  #edgesByNode = new Map<string, Set<string>>()

  constructor({ nodeTypes, historyLimit = 100, viewport }: FlowStoreOptions = {}) {
    this.nodeTypes = nodeTypes ?? new NodeTypeRegistry()
    this.#historyLimit = historyLimit
    this.viewport = viewport ?? { x: 0, y: 0, zoom: 1 }
  }

  /* ------------------------------------------------------------------------------------------------
   * Transactions and history
   * --------------------------------------------------------------------------------------------- */

  /** Open a transaction. Calls can be nested; only the outermost one commits. */
  begin(): void {
    if (this.#depth === 0) {
      this.#tx = {
        inverses: [],
        touched: new Set(),
        changes: new Set(),
        nodeIds: new Set(),
        edgeIds: new Set()
      }
    }
    this.#depth++
  }

  commit(): void {
    if (this.#depth === 0) throw new Error('FlowStore.commit() called without begin()')
    this.#depth--
    if (this.#depth === 0) this.#end(this.#tx as Transaction, true)
  }

  /** Undo everything done since the matching `begin()`, at every nesting level. */
  cancel(): void {
    if (this.#depth === 0) throw new Error('FlowStore.cancel() called without begin()')
    const tx = this.#tx as Transaction
    this.#depth = 0
    this.#tx = null
    this.#replay(tx.inverses)
  }

  /** Run `fn` as one transaction; it is rolled back if `fn` throws. */
  transaction<T>(fn: () => T): T {
    this.begin()
    try {
      const result = fn()
      this.commit()
      return result
    } catch (error) {
      if (this.#depth > 0) this.cancel()
      throw error
    }
  }

  get canUndo(): boolean {
    return this.#undoStack.length > 0
  }

  get canRedo(): boolean {
    return this.#redoStack.length > 0
  }

  undo(): boolean {
    const entry = this.#undoStack.pop()
    if (!entry) return false
    this.#redoStack.push({ actions: this.#replay(entry.actions) })
    this.#emit({ type: 'history' })
    return true
  }

  redo(): boolean {
    const entry = this.#redoStack.pop()
    if (!entry) return false
    this.#undoStack.push({ actions: this.#replay(entry.actions) })
    this.#emit({ type: 'history' })
    return true
  }

  clearHistory(): void {
    this.#undoStack = []
    this.#redoStack = []
    this.#emit({ type: 'history' })
  }

  #mutate<T>(fn: () => T): T {
    if (this.#depth > 0) return fn()
    return this.transaction(fn)
  }

  /** Run `actions` in reverse order inside a transaction and return the inverses they recorded. */
  #replay(actions: (() => void)[]): (() => void)[] {
    this.begin()
    const tx = this.#tx as Transaction
    try {
      for (let index = actions.length - 1; index >= 0; index--) actions[index]()
    } finally {
      this.#end(tx, false)
    }
    return tx.inverses
  }

  #end(tx: Transaction, recordHistory: boolean): void {
    this.#tx = null
    this.#depth = 0

    if (recordHistory && tx.inverses.length > 0) {
      this.#undoStack.push({ actions: tx.inverses })
      if (this.#undoStack.length > this.#historyLimit) this.#undoStack.shift()
      this.#redoStack = []
      tx.changes.add('history')
    }

    for (const type of CHANGE_ORDER) {
      if (!tx.changes.has(type)) continue
      this.#emit({
        type,
        ids: type === 'nodes' ? [...tx.nodeIds] : type === 'edges' ? [...tx.edgeIds] : undefined
      })
    }
  }

  /** Remember how to undo a change, once per entity per transaction. */
  #record(key: string, inverse: () => void): void {
    const tx = this.#tx
    if (!tx || tx.touched.has(key)) return
    tx.touched.add(key)
    tx.inverses.push(inverse)
  }

  #mark(type: ChangeType, id?: string): void {
    const tx = this.#tx
    if (!tx) throw new Error('FlowStore: mutations must run inside a transaction')
    tx.changes.add(type)
    if (id) (type === 'nodes' ? tx.nodeIds : tx.edgeIds).add(id)
  }

  #emit(change: Change): void {
    for (const listener of this.#listeners) listener(change)
  }

  #invalidate(): void {
    this.#indexDirty = true
    this.#contentBounds = null
    this.#geometryVersion++
  }

  /* ------------------------------------------------------------------------------------------------
   * Nodes
   * --------------------------------------------------------------------------------------------- */

  addNode(input: NodeInput): FlowNode {
    return this.#mutate(() => {
      const definition = this.nodeDefinition(input.type)
      const node: FlowNode = {
        id: input.id ?? createId('n'),
        type: definition.type,
        label: input.label ?? definition.label,
        position: { x: input.position.x, y: input.position.y },
        width: input.width ?? definition.width,
        height: input.height ?? definition.height
      }
      if (this.nodes.has(node.id)) throw new Error(`FlowStore: duplicate node id "${node.id}"`)

      this.nodes.set(node.id, node)
      this.#edgesByNode.set(node.id, new Set())
      this.#mark('nodes', node.id)
      this.#invalidate()
      this.#record(`node:${node.id}`, () => {
        this.removeNode(node.id)
      })
      return node
    })
  }

  /** Add a node whose center lands on `center`. */
  addNodeAt(type: string, center: Point, options: { label?: string } = {}): FlowNode {
    const definition = this.nodeDefinition(type)
    return this.addNode({
      type,
      label: options.label,
      position: { x: center.x - definition.width / 2, y: center.y - definition.height / 2 }
    })
  }

  /** Remove a node and every edge attached to it. Returns whether there was a node to remove. */
  removeNode(id: string): boolean {
    return this.#mutate(() => {
      const node = this.nodes.get(id)
      if (!node) return false

      const detachedEdges = this.connectedEdges(id)
      for (const edge of detachedEdges) this.#deleteEdge(edge.id)

      this.nodes.delete(id)
      this.#edgesByNode.delete(id)
      this.#dropFromSelectionAndHover(id)
      this.#mark('nodes', id)
      this.#invalidate()

      this.#record(`node:${id}`, () => {
        this.addNode({ ...node, position: { ...node.position } })
        for (const edge of detachedEdges) this.addEdge({ ...edge })
      })
      return true
    })
  }

  removeNodes(ids: Iterable<string>): number {
    return this.#mutate(() => {
      let removed = 0
      for (const id of ids) if (this.removeNode(id)) removed++
      return removed
    })
  }

  /** Change some properties of a node. Returns whether anything changed. */
  updateNode(id: string, patch: NodePatch): boolean {
    return this.#mutate(() => {
      const node = this.nodes.get(id)
      if (!node) return false

      const previous: NodePatch = {}
      let changed = false

      if (patch.label !== undefined && patch.label !== node.label) {
        previous.label = node.label
        node.label = patch.label
        changed = true
      }
      if (
        patch.position &&
        (patch.position.x !== node.position.x || patch.position.y !== node.position.y)
      ) {
        previous.position = { ...node.position }
        node.position = { x: patch.position.x, y: patch.position.y }
        changed = true
      }
      if (patch.width !== undefined && patch.width !== node.width) {
        previous.width = node.width
        node.width = patch.width
        changed = true
      }
      if (patch.height !== undefined && patch.height !== node.height) {
        previous.height = node.height
        node.height = patch.height
        changed = true
      }

      if (!changed) return false
      this.#mark('nodes', id)
      this.#invalidate()
      this.#record(`node:${id}`, () => {
        this.updateNode(id, previous)
      })
      return true
    })
  }

  /** Move several nodes at once, e.g. the whole selection while it is dragged. */
  setNodePositions(positions: Iterable<readonly [id: string, position: Point]>): void {
    this.#mutate(() => {
      for (const [id, position] of positions) this.updateNode(id, { position })
    })
  }

  /* ------------------------------------------------------------------------------------------------
   * Edges
   * --------------------------------------------------------------------------------------------- */

  /** Whether `source` and `target` name existing ports, belong to different nodes and are not yet wired. */
  canConnect(source: EdgeEndpoint, target: EdgeEndpoint): boolean {
    if (source.node === target.node) return false
    if (!this.portDefinition(source) || !this.portDefinition(target)) return false

    for (const edgeId of this.#edgesByNode.get(source.node) ?? []) {
      const edge = this.edges.get(edgeId)
      if (edge && sameEndpoints(edge.source, source) && sameEndpoints(edge.target, target))
        return false
    }
    return true
  }

  /** Add an edge if it is valid, otherwise return `null`. */
  connect(
    source: EdgeEndpoint,
    target: EdgeEndpoint,
    router: EdgeRouter = 'bezier'
  ): FlowEdge | null {
    return this.#mutate(() =>
      this.canConnect(source, target) ? this.addEdge({ source, target, router }) : null
    )
  }

  addEdge(input: EdgeInput): FlowEdge {
    return this.#mutate(() => {
      if (!this.portDefinition(input.source) || !this.portDefinition(input.target)) {
        throw new Error('FlowStore: both ends of an edge must name an existing port')
      }
      const edge: FlowEdge = {
        id: input.id ?? createId('e'),
        source: { ...input.source },
        target: { ...input.target },
        router: input.router ?? 'bezier'
      }
      if (this.edges.has(edge.id)) throw new Error(`FlowStore: duplicate edge id "${edge.id}"`)

      this.edges.set(edge.id, edge)
      this.#linkEdge(edge)
      this.#mark('edges', edge.id)
      this.#record(`edge:${edge.id}`, () => {
        this.removeEdge(edge.id)
      })
      return edge
    })
  }

  removeEdge(id: string): boolean {
    return this.#mutate(() => {
      const edge = this.edges.get(id)
      if (!edge) return false

      this.#deleteEdge(id)
      this.#record(`edge:${id}`, () => {
        this.addEdge({ ...edge })
      })
      return true
    })
  }

  /** Remove an edge without recording an inverse. */
  #deleteEdge(id: string): void {
    const edge = this.edges.get(id)
    if (!edge) return
    this.edges.delete(id)
    for (const nodeId of [edge.source.node, edge.target.node])
      this.#edgesByNode.get(nodeId)?.delete(id)
    this.#edgeGeometry.delete(id)
    this.#dropFromSelectionAndHover(id)
    this.#mark('edges', id)
  }

  #linkEdge(edge: FlowEdge): void {
    for (const nodeId of [edge.source.node, edge.target.node]) {
      let linked = this.#edgesByNode.get(nodeId)
      if (!linked) this.#edgesByNode.set(nodeId, (linked = new Set()))
      linked.add(edge.id)
    }
  }

  #dropFromSelectionAndHover(id: string): void {
    if (this.selection.delete(id)) this.#mark('selection')
    if (this.hover && this.hover.kind !== 'port' && this.hover.id === id) {
      this.hover = null
      this.#mark('hover')
    }
  }

  /* ------------------------------------------------------------------------------------------------
   * Selection
   * --------------------------------------------------------------------------------------------- */

  setSelection(ids: Iterable<string>): void {
    this.#mutate(() => {
      const next = new Set<string>()
      for (const id of ids) if (this.nodes.has(id) || this.edges.has(id)) next.add(id)
      if (next.size === this.selection.size && [...next].every((id) => this.selection.has(id)))
        return

      this.selection.clear()
      for (const id of next) this.selection.add(id)
      this.#mark('selection')
    })
  }

  addToSelection(ids: Iterable<string>): void {
    this.#mutate(() => {
      let changed = false
      for (const id of ids) {
        if ((this.nodes.has(id) || this.edges.has(id)) && !this.selection.has(id)) {
          this.selection.add(id)
          changed = true
        }
      }
      if (changed) this.#mark('selection')
    })
  }

  toggleInSelection(id: string): void {
    this.#mutate(() => {
      if (this.selection.has(id)) this.selection.delete(id)
      else if (this.nodes.has(id) || this.edges.has(id)) this.selection.add(id)
      else return
      this.#mark('selection')
    })
  }

  clearSelection(): void {
    this.#mutate(() => {
      if (this.selection.size === 0) return
      this.selection.clear()
      this.#mark('selection')
    })
  }

  selectAll(): void {
    this.#mutate(() => {
      let changed = false
      for (const id of this.nodes.keys()) changed = this.#select(id) || changed
      for (const id of this.edges.keys()) changed = this.#select(id) || changed
      if (changed) this.#mark('selection')
    })
  }

  #select(id: string): boolean {
    if (this.selection.has(id)) return false
    this.selection.add(id)
    return true
  }

  /** Remove every selected node and edge. Returns how many were removed. */
  deleteSelection(): number {
    return this.#mutate(() => {
      const targets = [...this.selection]
      for (const id of targets) {
        // Removing a node also removes its edges, so check what is still there before each step.
        if (this.nodes.has(id)) this.removeNode(id)
        else if (this.edges.has(id)) this.removeEdge(id)
      }
      this.clearSelection()
      return targets.filter((id) => !this.nodes.has(id) && !this.edges.has(id)).length
    })
  }

  /* ------------------------------------------------------------------------------------------------
   * Hover and viewport (never part of the history)
   * --------------------------------------------------------------------------------------------- */

  setHover(next: Hover): void {
    this.#mutate(() => {
      if (sameHover(this.hover, next)) return
      this.hover = next
      this.#mark('hover')
    })
  }

  setViewport(viewport: Viewport): void {
    this.#mutate(() => {
      this.viewport = { ...viewport }
      this.#mark('viewport')
    })
  }

  /** Zoom by `factor` keeping the world point under the screen `anchor` in place. */
  zoomAt(anchor: Point, factor: number): void {
    this.setViewport(zoomViewport(this.viewport, factor, anchor))
  }

  panBy(dx: number, dy: number): void {
    this.setViewport(panViewport(this.viewport, dx, dy))
  }

  /** Show the whole diagram inside a canvas of `size`. */
  fitView(size: Size, padding?: number): void {
    const bounds = this.contentBounds()
    this.setViewport(bounds ? fitViewport(bounds, size, padding) : { x: 0, y: 0, zoom: 1 })
  }

  /* ------------------------------------------------------------------------------------------------
   * Documents
   * --------------------------------------------------------------------------------------------- */

  /** Replace everything. The history is reset. */
  load(document: FlowDocument): void {
    this.#mutate(() => {
      this.nodes.clear()
      this.edges.clear()
      this.selection.clear()
      this.hover = null
      this.#edgesByNode.clear()
      this.#edgeGeometry.clear()
      this.#undoStack = []
      this.#redoStack = []

      for (const source of document.nodes) {
        const node: FlowNode = { ...source, position: { ...source.position } }
        this.nodes.set(node.id, node)
        this.#edgesByNode.set(node.id, new Set())
      }
      for (const source of document.edges) {
        const edge: FlowEdge = {
          ...source,
          source: { ...source.source },
          target: { ...source.target }
        }
        this.edges.set(edge.id, edge)
        this.#linkEdge(edge)
      }
      this.viewport = document.viewport ? { ...document.viewport } : { x: 0, y: 0, zoom: 1 }
      this.#invalidate()

      for (const type of CHANGE_ORDER) this.#mark(type)
    })
  }

  /** A plain, structured-cloneable snapshot. */
  toDocument(): FlowDocument {
    return {
      version: 1,
      nodes: Array.from(this.nodes.values(), (node) => ({
        ...node,
        position: { ...node.position }
      })),
      edges: Array.from(this.edges.values(), (edge) => ({
        ...edge,
        source: { ...edge.source },
        target: { ...edge.target }
      })),
      viewport: { ...this.viewport }
    }
  }

  /* ------------------------------------------------------------------------------------------------
   * Queries
   * --------------------------------------------------------------------------------------------- */

  getNode(id: string): FlowNode | undefined {
    return this.nodes.get(id)
  }

  getEdge(id: string): FlowEdge | undefined {
    return this.edges.get(id)
  }

  nodeDefinition(node: FlowNode | string): NodeTypeDefinition {
    const type = typeof node === 'string' ? node : node.type
    const definition = this.nodeTypes.get(type)
    if (!definition) throw new Error(`FlowStore: unknown node type "${type}"`)
    return definition
  }

  portDefinition(endpoint: EdgeEndpoint): PortDefinition | undefined {
    const node = this.nodes.get(endpoint.node)
    return node
      ? this.nodeDefinition(node).ports.find((port) => port.id === endpoint.port)
      : undefined
  }

  /** World position of a port, or `null` if the node or the port does not exist. */
  portPoint(endpoint: EdgeEndpoint): Point | null {
    const node = this.nodes.get(endpoint.node)
    const port = this.portDefinition(endpoint)
    return node && port ? portAnchor(node, port) : null
  }

  rectOf(id: string): Rect | null {
    const node = this.nodes.get(id)
    return node ? nodeRect(node) : null
  }

  /** Nodes whose box intersects `area`. The spatial index makes this cheap for large diagrams. */
  queryNodes(area: Rect): FlowNode[] {
    if (this.#indexDirty) {
      this.#index.clear(WORLD)
      for (const node of this.nodes.values()) this.#index.insert(node.id, nodeRect(node))
      this.#indexDirty = false
    }

    const result: FlowNode[] = []
    for (const id of this.#index.query(area)) {
      const node = this.nodes.get(id)
      if (node) result.push(node)
    }
    return result
  }

  /** The smallest box containing every node, or `null` for an empty diagram. */
  contentBounds(): Rect | null {
    if (this.#contentBounds) return this.#contentBounds

    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const node of this.nodes.values()) {
      minX = Math.min(minX, node.position.x)
      minY = Math.min(minY, node.position.y)
      maxX = Math.max(maxX, node.position.x + node.width)
      maxY = Math.max(maxY, node.position.y + node.height)
    }
    this.#contentBounds =
      this.nodes.size === 0 ? null : { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
    return this.#contentBounds
  }

  #anchor(endpoint: EdgeEndpoint): PortAnchor | null {
    const point = this.portPoint(endpoint)
    const port = this.portDefinition(endpoint)
    return point && port ? { point, direction: port.direction } : null
  }

  /**
   * Geometry of an edge in world coordinates. Cached per edge and only recomputed when something
   * it depends on changed, so panning and zooming never re-route anything.
   */
  edgeGeometry(id: string): EdgeGeometry | null {
    const cached = this.#edgeGeometry.get(id)
    if (cached && cached.version === this.#geometryVersion) return cached.geometry

    const edge = this.edges.get(id)
    if (!edge) {
      this.#edgeGeometry.delete(id)
      return null
    }
    const source = this.#anchor(edge.source)
    const target = this.#anchor(edge.target)
    if (!source || !target) return null

    const geometry = computeEdgeGeometry(id, edge.router, source, target)
    this.#edgeGeometry.set(id, { version: this.#geometryVersion, geometry })
    return geometry
  }

  connectedEdges(nodeId: string): FlowEdge[] {
    const result: FlowEdge[] = []
    for (const edgeId of this.#edgesByNode.get(nodeId) ?? []) {
      const edge = this.edges.get(edgeId)
      if (edge) result.push(edge)
    }
    return result
  }

  /* ------------------------------------------------------------------------------------------------
   * Subscriptions
   * --------------------------------------------------------------------------------------------- */

  /** Be told after each transaction what changed. Returns a function that unsubscribes. */
  subscribe(listener: Listener): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }
}

const sameHover = (a: Hover, b: Hover): boolean => {
  if (a === b) return true
  if (!a || !b || a.kind !== b.kind) return false
  if (a.kind === 'port') return b.kind === 'port' && a.node === b.node && a.port === b.port
  return (b.kind === 'node' || b.kind === 'edge') && a.id === b.id
}
