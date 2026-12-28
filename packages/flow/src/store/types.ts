import type { EdgeRouterRegistry } from '../geometry/routers'
import type { NodeTypeRegistry } from '../node-types'
import type {
  Accent,
  EdgeEndpoint,
  EdgeRouter,
  FlowEdge,
  FlowNode,
  NodeAppearance,
  Point,
  PortDefinition,
  Viewport
} from '../types'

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
  /** For `nodes` changes, `true` when nodes were added, removed or resized (as opposed to moved). */
  structural?: boolean
}

export type Listener = (change: Change) => void

export interface TransactionOptions {
  /** Whether this transaction should push an entry onto the undo stack. Defaults to `true`. */
  recordHistory?: boolean
}

export interface NodeInput {
  type: string
  position: Point
  label?: string
  width?: number
  height?: number
  ports?: readonly PortDefinition[]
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
    | 'ports'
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
