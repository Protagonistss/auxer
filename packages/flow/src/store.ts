import { computeEdgeGeometry, type EdgeGeometry, type PortAnchor } from './geometry/edge'
import { nodeRect, portAnchor } from './geometry/node'
import { EdgeRouterRegistry } from './geometry/routers'
import { createId } from './id'
import { fitViewport, panViewport, zoomViewport } from './math/viewport'
import { NodeTypeRegistry } from './node-types'
import { SpatialHashGrid } from './spatial/grid'
import type {
  Accent,
  EdgeEndpoint,
  EdgeRouter,
  FlowDocument,
  FlowEdge,
  FlowNode,
  NodeAppearance,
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
  data?: Record<string, unknown>
  draggable?: boolean
  selectable?: boolean
  resizable?: boolean
  appearance?: NodeAppearance
  /** Defaults to a generated id. Pass one to restore a node exactly. */
  id?: string
}

export interface EdgeInput {
  source: EdgeEndpoint
  target: EdgeEndpoint
  router?: EdgeRouter
  label?: string
  labelLines?: readonly string[]
  waypoints?: readonly Point[]
  junction?: Point
  groupId?: string
  cornerRadius?: number
  accent?: Accent
  data?: Record<string, unknown>
  /** Defaults to a generated id. Pass one to restore an edge exactly. */
  id?: string
}

export type NodePatch = Partial<
  Pick<
    FlowNode,
    | 'label'
    | 'position'
    | 'width'
    | 'height'
    | 'data'
    | 'draggable'
    | 'selectable'
    | 'resizable'
    | 'appearance'
  >
>

export type EdgePatch = Partial<
  Pick<
    FlowEdge,
    | 'router'
    | 'source'
    | 'target'
    | 'label'
    | 'labelLines'
    | 'waypoints'
    | 'junction'
    | 'groupId'
    | 'cornerRadius'
    | 'accent'
    | 'data'
  >
>

export interface ApplyLayoutOptions {
  waypoints?: Iterable<readonly [edgeId: string, points: readonly Point[] | undefined]>
  junctions?: Iterable<readonly [edgeId: string, point: Point | undefined]>
  /** Whether the layout update should be recorded in the undo stack. Defaults to `true`. */
  recordHistory?: boolean
}

export interface FlowStoreOptions {
  nodeTypes?: NodeTypeRegistry
  edgeRouters?: EdgeRouterRegistry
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

const sameEndpoints = (a: EdgeEndpoint, b: EdgeEndpoint): boolean =>
  a.node === b.node && a.port === b.port

const clonePoints = (points: readonly Point[] | undefined): Point[] | undefined =>
  points ? points.map((point) => ({ x: point.x, y: point.y })) : undefined

const cloneData = (
  data: Record<string, unknown> | undefined
): Record<string, unknown> | undefined => (data ? { ...data } : undefined)

const sameAppearance = (a: NodeAppearance | undefined, b: NodeAppearance | undefined): boolean =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    a.stroke === b.stroke &&
    a.accent === b.accent &&
    a.badge === b.badge)

const sameEndpoint = (a: EdgeEndpoint, b: EdgeEndpoint): boolean =>
  a.node === b.node && a.port === b.port

const cloneEdgeInput = (edge: FlowEdge): EdgeInput => {
  const copy: EdgeInput = {
    id: edge.id,
    source: { ...edge.source },
    target: { ...edge.target },
    router: edge.router
  }
  if (edge.label !== undefined) copy.label = edge.label
  if (edge.labelLines !== undefined) copy.labelLines = [...edge.labelLines]
  if (edge.waypoints !== undefined) copy.waypoints = clonePoints(edge.waypoints)
  if (edge.junction !== undefined) copy.junction = { ...edge.junction }
  if (edge.groupId !== undefined) copy.groupId = edge.groupId
  if (edge.cornerRadius !== undefined) copy.cornerRadius = edge.cornerRadius
  if (edge.accent !== undefined) copy.accent = edge.accent
  if (edge.data !== undefined) copy.data = cloneData(edge.data)
  return copy
}

const samePoints = (a: readonly Point[] | undefined, b: readonly Point[] | undefined): boolean => {
  if (a === b) return true
  if (!a || !b || a.length !== b.length) return false
  for (let index = 0; index < a.length; index++) {
    if (a[index]?.x !== b[index]?.x || a[index]?.y !== b[index]?.y) return false
  }
  return true
}

const sameLines = (a: readonly string[] | undefined, b: readonly string[] | undefined): boolean => {
  if (a === b) return true
  if (!a || !b || a.length !== b.length) return false
  for (let index = 0; index < a.length; index++) {
    if (a[index] !== b[index]) return false
  }
  return true
}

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
  readonly edgeRouters: EdgeRouterRegistry
  viewport: Viewport
  hover: Hover = null

  readonly #historyLimit: number
  #undoStack: HistoryEntry[] = []
  #redoStack: HistoryEntry[] = []
  #depth = 0
  #tx: Transaction | null = null
  #listeners = new Set<Listener>()
  #nodeIndex = new SpatialHashGrid({ cellSize: 256 })
  #edgeIndex = new SpatialHashGrid({ cellSize: 512 })
  #queryIds: string[] = []
  #contentBounds: Rect | null = null
  #edgeGeometry = new Map<string, EdgeGeometry>()
  #dirtyEdgeIds = new Set<string>()
  #edgesByNode = new Map<string, Set<string>>()
  #sceneVersion = 0
  #viewportVersion = 0
  #selectionVersion = 0
  #hoverVersion = 0

  constructor({ nodeTypes, edgeRouters, historyLimit = 100, viewport }: FlowStoreOptions = {}) {
    this.nodeTypes = nodeTypes ?? new NodeTypeRegistry()
    this.edgeRouters = edgeRouters ?? new EdgeRouterRegistry()
    this.#historyLimit = historyLimit
    this.viewport = viewport ?? { x: 0, y: 0, zoom: 1 }
  }

  /** Monotonic version bumped whenever nodes or edges change (never on pan, zoom, selection or hover). */
  get sceneVersion(): number {
    return this.#sceneVersion
  }

  /** Monotonic version bumped whenever the viewport changes. */
  get viewportVersion(): number {
    return this.#viewportVersion
  }

  /** Monotonic version bumped whenever the selection changes. */
  get selectionVersion(): number {
    return this.#selectionVersion
  }

  /** Monotonic version bumped whenever the hover target changes. */
  get hoverVersion(): number {
    return this.#hoverVersion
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
    if (type === 'document' || type === 'nodes' || type === 'edges') this.#sceneVersion++
    else if (type === 'viewport') this.#viewportVersion++
    else if (type === 'selection') this.#selectionVersion++
    else if (type === 'hover') this.#hoverVersion++
  }

  #emit(change: Change): void {
    for (const listener of this.#listeners) listener(change)
  }

  #invalidateEdge(edgeId: string): void {
    this.#edgeGeometry.delete(edgeId)
    this.#dirtyEdgeIds.add(edgeId)
  }

  #invalidateConnectedEdges(nodeId: string): void {
    const connected = this.#edgesByNode.get(nodeId)
    if (!connected) return
    for (const edgeId of connected) this.#invalidateEdge(edgeId)
  }

  #invalidatePortSiblings(endpoint: EdgeEndpoint): void {
    const connected = this.#edgesByNode.get(endpoint.node)
    if (!connected) return
    for (const edgeId of connected) {
      const sibling = this.edges.get(edgeId)
      if (sibling && sameEndpoints(sibling.source, endpoint)) this.#invalidateEdge(edgeId)
    }
  }

  /**
   * Compute a centered lane offset for edges leaving the same source port (e.g. -0.5, +0.5 for two
   * siblings) so parallel/fan-out edges never overlap on top of each other. Runs in O(out-degree).
   */
  #laneOffset(edge: FlowEdge): number {
    const connected = this.#edgesByNode.get(edge.source.node)
    if (!connected || connected.size <= 1) return 0

    let count = 0
    let index = 0
    for (const edgeId of connected) {
      const candidate = this.edges.get(edgeId)
      if (!candidate || !sameEndpoints(candidate.source, edge.source)) continue
      if (edgeId === edge.id) index = count
      count++
    }
    if (count <= 1) return 0
    return index - (count - 1) / 2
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
      if (input.data !== undefined) node.data = cloneData(input.data)
      if (input.draggable !== undefined) node.draggable = input.draggable
      if (input.selectable !== undefined) node.selectable = input.selectable
      if (input.resizable !== undefined) node.resizable = input.resizable
      if (input.appearance !== undefined) node.appearance = { ...input.appearance }

      if (this.nodes.has(node.id)) throw new Error(`FlowStore: duplicate node id "${node.id}"`)

      this.nodes.set(node.id, node)
      this.#edgesByNode.set(node.id, new Set())
      this.#nodeIndex.insert(node.id, nodeRect(node))
      this.#contentBounds = null
      this.#mark('nodes', node.id)
      this.#record(`node:${node.id}`, () => {
        this.removeNode(node.id)
      })
      return node
    })
  }

  /** Add a node whose center lands on `center`. */
  addNodeAt(
    type: string,
    center: Point,
    options: { label?: string; data?: Record<string, unknown> } = {}
  ): FlowNode {
    const definition = this.nodeDefinition(type)
    return this.addNode({
      type,
      label: options.label,
      data: options.data,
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
      this.#nodeIndex.remove(id)
      this.#contentBounds = null
      this.#dropFromSelectionAndHover(id)
      this.#mark('nodes', id)

      const snapshot: NodeInput = {
        ...node,
        position: { ...node.position },
        data: cloneData(node.data)
      }
      const edgeSnapshots = detachedEdges.map(cloneEdgeInput)
      this.#record(`node:${id}`, () => {
        this.addNode(snapshot)
        for (const edge of edgeSnapshots) this.addEdge(edge)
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
      let geometryChanged = false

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
        geometryChanged = true
      }
      if (patch.width !== undefined && patch.width !== node.width) {
        previous.width = node.width
        node.width = patch.width
        changed = true
        geometryChanged = true
      }
      if (patch.height !== undefined && patch.height !== node.height) {
        previous.height = node.height
        node.height = patch.height
        changed = true
        geometryChanged = true
      }
      if ('data' in patch && patch.data !== node.data) {
        previous.data = cloneData(node.data)
        if (patch.data === undefined) delete node.data
        else node.data = cloneData(patch.data)
        changed = true
      }
      if ('draggable' in patch && patch.draggable !== node.draggable) {
        previous.draggable = node.draggable
        if (patch.draggable === undefined) delete node.draggable
        else node.draggable = patch.draggable
        changed = true
      }
      if ('selectable' in patch && patch.selectable !== node.selectable) {
        previous.selectable = node.selectable
        if (patch.selectable === undefined) delete node.selectable
        else node.selectable = patch.selectable
        changed = true
      }
      if ('resizable' in patch && patch.resizable !== node.resizable) {
        previous.resizable = node.resizable
        if (patch.resizable === undefined) delete node.resizable
        else node.resizable = patch.resizable
        changed = true
      }
      if ('appearance' in patch && !sameAppearance(patch.appearance, node.appearance)) {
        previous.appearance = node.appearance
        if (patch.appearance === undefined) delete node.appearance
        else node.appearance = { ...patch.appearance }
        changed = true
      }

      if (!changed) return false
      if (geometryChanged) {
        this.#nodeIndex.update(id, nodeRect(node))
        this.#invalidateConnectedEdges(id)
        this.#contentBounds = null
      }
      this.#mark('nodes', id)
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

  /**
   * Apply positions (and optional edge waypoints) computed by a layout engine in one transaction.
   * Set `recordHistory: false` for pure derived views such as auto-laid-out state diagrams.
   */
  applyLayout(
    positions: Iterable<readonly [id: string, position: Point]>,
    { waypoints, junctions, recordHistory = true }: ApplyLayoutOptions = {}
  ): void {
    const run = () => {
      for (const [id, position] of positions) this.updateNode(id, { position })
      if (waypoints) {
        for (const [edgeId, points] of waypoints) this.updateEdge(edgeId, { waypoints: points })
      }
      if (junctions) {
        for (const [edgeId, point] of junctions) this.updateEdge(edgeId, { junction: point })
      }
    }

    if (recordHistory) {
      this.#mutate(run)
      return
    }

    this.begin()
    const tx = this.#tx as Transaction
    try {
      run()
    } finally {
      this.#end(tx, false)
    }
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
      if (input.label !== undefined) edge.label = input.label
      if (input.labelLines !== undefined) edge.labelLines = [...input.labelLines]
      if (input.waypoints !== undefined) edge.waypoints = clonePoints(input.waypoints)
      if (input.junction !== undefined) edge.junction = { ...input.junction }
      if (input.groupId !== undefined) edge.groupId = input.groupId
      if (input.cornerRadius !== undefined) edge.cornerRadius = input.cornerRadius
      if (input.accent !== undefined) edge.accent = input.accent
      if (input.data !== undefined) edge.data = cloneData(input.data)

      if (this.edges.has(edge.id)) throw new Error(`FlowStore: duplicate edge id "${edge.id}"`)

      this.edges.set(edge.id, edge)
      this.#linkEdge(edge)
      this.#invalidatePortSiblings(edge.source)
      this.#mark('edges', edge.id)
      this.#record(`edge:${edge.id}`, () => {
        this.removeEdge(edge.id)
      })
      return edge
    })
  }

  /** Change properties of an edge. Returns whether anything changed. */
  updateEdge(id: string, patch: EdgePatch): boolean {
    return this.#mutate(() => {
      const edge = this.edges.get(id)
      if (!edge) return false

      const previous: EdgePatch = {}
      let changed = false

      if (patch.router !== undefined && patch.router !== edge.router) {
        previous.router = edge.router
        edge.router = patch.router
        changed = true
      }
      if ('label' in patch && patch.label !== edge.label) {
        previous.label = edge.label
        if (patch.label === undefined) delete edge.label
        else edge.label = patch.label
        changed = true
      }
      if ('labelLines' in patch && !sameLines(patch.labelLines, edge.labelLines)) {
        previous.labelLines = edge.labelLines ? [...edge.labelLines] : undefined
        if (patch.labelLines === undefined) delete edge.labelLines
        else edge.labelLines = [...patch.labelLines]
        changed = true
      }
      // Moving an end re-links the edge in the per-node index; the geometry follows on invalidate.
      for (const end of ['source', 'target'] as const) {
        const next = patch[end]
        if (next && !sameEndpoint(next, edge[end])) {
          if (!this.portDefinition(next)) {
            throw new Error('FlowStore: both ends of an edge must name an existing port')
          }
          previous[end] = { ...edge[end] }
          this.#edgesByNode.get(edge[end].node)?.delete(id)
          edge[end] = { ...next }
          this.#linkEdge(edge)
          this.#invalidatePortSiblings(previous[end])
          changed = true
        }
      }
      if ('waypoints' in patch && !samePoints(patch.waypoints, edge.waypoints)) {
        previous.waypoints = clonePoints(edge.waypoints)
        if (patch.waypoints === undefined) delete edge.waypoints
        else edge.waypoints = clonePoints(patch.waypoints)
        changed = true
      }
      if (
        'junction' in patch &&
        (patch.junction?.x !== edge.junction?.x || patch.junction?.y !== edge.junction?.y)
      ) {
        previous.junction = edge.junction ? { ...edge.junction } : undefined
        if (patch.junction === undefined) delete edge.junction
        else edge.junction = { ...patch.junction }
        changed = true
      }
      if ('groupId' in patch && patch.groupId !== edge.groupId) {
        previous.groupId = edge.groupId
        if (patch.groupId === undefined) delete edge.groupId
        else edge.groupId = patch.groupId
        changed = true
      }
      if ('cornerRadius' in patch && patch.cornerRadius !== edge.cornerRadius) {
        previous.cornerRadius = edge.cornerRadius
        if (patch.cornerRadius === undefined) delete edge.cornerRadius
        else edge.cornerRadius = patch.cornerRadius
        changed = true
      }
      if ('accent' in patch && patch.accent !== edge.accent) {
        previous.accent = edge.accent
        if (patch.accent === undefined) delete edge.accent
        else edge.accent = patch.accent
        changed = true
      }
      if ('data' in patch && patch.data !== edge.data) {
        previous.data = cloneData(edge.data)
        if (patch.data === undefined) delete edge.data
        else edge.data = cloneData(patch.data)
        changed = true
      }

      if (!changed) return false
      this.#invalidateEdge(id)
      this.#mark('edges', id)
      this.#record(`edge:${id}`, () => {
        this.updateEdge(id, previous)
      })
      return true
    })
  }

  /** Switch the routing algorithm for every edge in one transaction (or without history). */
  setEdgesRouter(
    router: EdgeRouter,
    { recordHistory = false }: { recordHistory?: boolean } = {}
  ): void {
    const run = () => {
      for (const edge of this.edges.values()) {
        if (edge.router !== router) this.updateEdge(edge.id, { router })
      }
    }
    if (recordHistory) {
      this.#mutate(run)
      return
    }
    this.begin()
    const tx = this.#tx as Transaction
    try {
      run()
    } finally {
      this.#end(tx, false)
    }
  }

  removeEdge(id: string): boolean {
    return this.#mutate(() => {
      const edge = this.edges.get(id)
      if (!edge) return false

      const snapshot: EdgeInput = {
        ...edge,
        source: { ...edge.source },
        target: { ...edge.target },
        waypoints: clonePoints(edge.waypoints),
        labelLines: edge.labelLines ? [...edge.labelLines] : undefined,
        data: cloneData(edge.data)
      }
      this.#deleteEdge(id)
      this.#record(`edge:${id}`, () => {
        this.addEdge(snapshot)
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
    this.#dirtyEdgeIds.delete(id)
    this.#edgeIndex.remove(id)
    this.#invalidatePortSiblings(edge.source)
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
      if (
        this.viewport.x === viewport.x &&
        this.viewport.y === viewport.y &&
        this.viewport.zoom === viewport.zoom
      ) {
        return
      }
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
  fitView(size: Size, padding?: number, maxZoom?: number): void {
    const bounds = this.contentBounds()
    this.setViewport(bounds ? fitViewport(bounds, size, padding, maxZoom) : { x: 0, y: 0, zoom: 1 })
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
      this.#dirtyEdgeIds.clear()
      this.#nodeIndex.clear()
      this.#edgeIndex.clear()
      this.#contentBounds = null
      this.#undoStack = []
      this.#redoStack = []

      for (const source of document.nodes) {
        const node: FlowNode = { ...source, position: { ...source.position } }
        if (source.data !== undefined) node.data = cloneData(source.data)
        if (source.appearance !== undefined) node.appearance = { ...source.appearance }
        this.nodes.set(node.id, node)
        this.#edgesByNode.set(node.id, new Set())
        this.#nodeIndex.insert(node.id, nodeRect(node))
      }
      for (const source of document.edges) {
        const edge: FlowEdge = {
          ...source,
          source: { ...source.source },
          target: { ...source.target }
        }
        if (source.waypoints !== undefined) edge.waypoints = clonePoints(source.waypoints)
        if (source.labelLines !== undefined) edge.labelLines = [...source.labelLines]
        if (source.junction !== undefined) edge.junction = { ...source.junction }
        if (source.data !== undefined) edge.data = cloneData(source.data)
        this.edges.set(edge.id, edge)
        this.#linkEdge(edge)
        this.#dirtyEdgeIds.add(edge.id)
      }
      this.viewport = document.viewport ? { ...document.viewport } : { x: 0, y: 0, zoom: 1 }

      for (const type of CHANGE_ORDER) this.#mark(type)
    })
  }

  /** A plain, structured-cloneable snapshot. */
  toDocument(): FlowDocument {
    return {
      version: 1,
      nodes: Array.from(this.nodes.values(), (node) => {
        const copy: FlowNode = { ...node, position: { ...node.position } }
        if (node.data !== undefined) copy.data = cloneData(node.data)
        if (node.appearance !== undefined) copy.appearance = { ...node.appearance }
        return copy
      }),
      edges: Array.from(this.edges.values(), (edge) => {
        const copy: FlowEdge = {
          ...edge,
          source: { ...edge.source },
          target: { ...edge.target }
        }
        if (edge.waypoints !== undefined) copy.waypoints = clonePoints(edge.waypoints)
        if (edge.labelLines !== undefined) copy.labelLines = [...edge.labelLines]
        if (edge.junction !== undefined) copy.junction = { ...edge.junction }
        if (edge.data !== undefined) copy.data = cloneData(edge.data)
        return copy
      }),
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

  /** Nodes whose box intersects `area`. Answered incrementally via the spatial hash grid. */
  queryNodes(area: Rect): FlowNode[] {
    this.#queryIds.length = 0
    this.#nodeIndex.query(area, this.#queryIds)

    const result: FlowNode[] = []
    for (let index = 0; index < this.#queryIds.length; index++) {
      const node = this.nodes.get(this.#queryIds[index] as string)
      if (node) result.push(node)
    }
    return result
  }

  /** Edges whose bounding box intersects `area`. Only dirty edges are recomputed before querying. */
  queryEdges(area: Rect): EdgeGeometry[] {
    this.#flushDirtyEdges()

    this.#queryIds.length = 0
    this.#edgeIndex.query(area, this.#queryIds)

    const result: EdgeGeometry[] = []
    for (let index = 0; index < this.#queryIds.length; index++) {
      const geometry = this.#edgeGeometry.get(this.#queryIds[index] as string)
      if (geometry) result.push(geometry)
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

  #flushDirtyEdges(): void {
    if (this.#dirtyEdgeIds.size === 0) return
    for (const id of this.#dirtyEdgeIds) this.#syncEdge(id)
    this.#dirtyEdgeIds.clear()
  }

  #syncEdge(id: string): EdgeGeometry | null {
    const edge = this.edges.get(id)
    if (!edge) {
      this.#edgeGeometry.delete(id)
      this.#edgeIndex.remove(id)
      return null
    }
    const source = this.#anchor(edge.source)
    const target = this.#anchor(edge.target)
    if (!source || !target) {
      this.#edgeGeometry.delete(id)
      this.#edgeIndex.remove(id)
      return null
    }

    const geometry = computeEdgeGeometry(id, edge.router, source, target, {
      waypoints: edge.waypoints,
      junction: edge.junction,
      groupId: edge.groupId,
      label: edge.label,
      labelLines: edge.labelLines,
      accent: edge.accent,
      laneOffset: this.#laneOffset(edge),
      cornerRadius: edge.cornerRadius,
      routers: this.edgeRouters
    })
    this.#edgeGeometry.set(id, geometry)
    this.#edgeIndex.update(id, geometry.bounds)
    return geometry
  }

  /**
   * Geometry of an edge in world coordinates. Cached per edge and only invalidated when one of its
   * own endpoints or properties changes.
   */
  edgeGeometry(id: string): EdgeGeometry | null {
    if (!this.#dirtyEdgeIds.has(id)) {
      const cached = this.#edgeGeometry.get(id)
      if (cached) return cached
    }
    this.#dirtyEdgeIds.delete(id)
    return this.#syncEdge(id)
  }

  connectedEdges(nodeId: string): FlowEdge[] {
    const result: FlowEdge[] = []
    for (const edgeId of this.#edgesByNode.get(nodeId) ?? []) {
      const edge = this.edges.get(edgeId)
      if (edge) result.push(edge)
    }
    return result
  }

  incomingEdges(nodeId: string): FlowEdge[] {
    const result: FlowEdge[] = []
    for (const edgeId of this.#edgesByNode.get(nodeId) ?? []) {
      const edge = this.edges.get(edgeId)
      if (edge && edge.target.node === nodeId) result.push(edge)
    }
    return result
  }

  outgoingEdges(nodeId: string): FlowEdge[] {
    const result: FlowEdge[] = []
    for (const edgeId of this.#edgesByNode.get(nodeId) ?? []) {
      const edge = this.edges.get(edgeId)
      if (edge && edge.source.node === nodeId) result.push(edge)
    }
    return result
  }

  /** Connected edge ids for fast O(deg) renderer splitting without allocating edge arrays. */
  connectedEdgeIds(nodeId: string): ReadonlySet<string> | undefined {
    return this.#edgesByNode.get(nodeId)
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
