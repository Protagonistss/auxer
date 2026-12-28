import {
  FlowStore,
  NodeTypeRegistry,
  type FlowDocument,
  type NodeTypeDefinition,
  type PortDefinition
} from '../core'
import { layoutStore, type LayoutDirection, type LayoutResult } from '../layout'

/**
 * A state machine specification: a list of states, the initial one, and transitions between them.
 * `createStateMachine` turns it into a laid-out `FlowStore`, so consumers only hand over domain
 * data without positioning nodes by hand.
 */
export interface StateMachineState {
  /** Stable id; also becomes the node id. */
  value: string
  /** Display name; defaults to `value`. */
  label?: string
}

export interface StateMachineTransition {
  /** One start state or several; several share one label and one convergence point. */
  from: string | readonly string[]
  to: string
  /** The action. Whitespace-only marks the transition as invalid (`accent: 'danger'`). */
  action: string
  /** Display text that replaces `action` on the diagram. */
  label?: string
  /** Role ids; resolved through `StateMachineOptions.roles` and joined onto one label line. */
  roles?: readonly string[]
  /** Guard in the host's own words, drawn as a label line of its own. */
  visibleOn?: string
}

export interface StateMachineSpec {
  states: readonly (string | StateMachineState)[]
  initial: string
  transitions: readonly StateMachineTransition[]
}

export interface StateMachineOptions {
  /** Role id to display name. */
  roles?: Readonly<Record<string, string>>
  /** Separator used when joining multiple role labels. Defaults to `', '`. */
  roleSeparator?: string
  /** Container width in CSS pixels. The LR layout is kept as long as it fits at 85% or larger; otherwise it switches to TB. */
  containerWidth?: number
  /** Forces a direction; by default it follows `containerWidth`. */
  direction?: LayoutDirection
  /** Display label for the registered `'state'` node type. Defaults to `'State'`. */
  stateTypeLabel?: string
  /** Badges for derived states. Pass `''` to hide one. Defaults to `{ initial: 'Initial', unreachable: 'Unreachable' }`. */
  badges?: { initial?: string; unreachable?: string }
}

export interface StateMachineModel {
  store: FlowStore
  layout: LayoutResult
  /** State values no transition reaches, in declaration order. */
  unreachable: readonly string[]
  /** The node type template used by the states, with ports matching the chosen layout direction. */
  nodeType: NodeTypeDefinition
}

export const STATE_NODE_TYPE = 'state'

const NODE_HEIGHT = 36
const MIN_NODE_WIDTH = 96
const MAX_NODE_WIDTH = 240
const NODE_PADDING = 32
const LABEL_SIZE = 13
/** The LR layout is given up only when it would have to shrink below this. */
const MIN_FIT_SCALE = 0.85

/**
 * Ports of a state for one direction:
 * - `in` / `out`: main flow axis
 * - `back`: positive outer corridor (bottom in LR, right in TB)
 * - `alt`: negative outer corridor (top in LR, left in TB)
 */
export const statePorts = (direction: LayoutDirection): readonly PortDefinition[] =>
  direction === 'TB'
    ? [
        { id: 'in', x: 0.5, y: 0, direction: 'up' },
        { id: 'out', x: 0.5, y: 1, direction: 'down' },
        { id: 'back', x: 1, y: 0.5, direction: 'right' },
        { id: 'alt', x: 0, y: 0.5, direction: 'left' }
      ]
    : [
        { id: 'in', x: 0, y: 0.5, direction: 'left' },
        { id: 'out', x: 1, y: 0.5, direction: 'right' },
        { id: 'back', x: 0.5, y: 1, direction: 'down' },
        { id: 'alt', x: 0.5, y: 0, direction: 'up' }
      ]

export const stateNodeType = (direction: LayoutDirection, label = 'State'): NodeTypeDefinition => ({
  type: STATE_NODE_TYPE,
  label,
  shape: 'rounded',
  width: 120,
  height: NODE_HEIGHT,
  ports: statePorts(direction)
})

/** A fresh store holding nothing but the state machine. */
export const createStateMachine = (
  spec: StateMachineSpec,
  options: StateMachineOptions = {}
): StateMachineModel =>
  applyStateMachine(new FlowStore({ nodeTypes: new NodeTypeRegistry([]) }), spec, options)

/**
 * Replaces the contents of `store` with the laid-out state machine. Ensures the `'state'` type is
 * registered if missing without overwriting an existing type definition — direction-specific ports
 * are attached per node so multiple orientations never collide.
 */
export const applyStateMachine = (
  store: FlowStore,
  spec: StateMachineSpec,
  options: StateMachineOptions = {}
): StateMachineModel => {
  const states = normalizeStates(spec.states)
  const known = new Set(states.map((state) => state.value))
  if (!known.has(spec.initial)) {
    throw new Error(
      `createStateMachine: the initial state "${spec.initial}" is not one of the states`
    )
  }

  const roleSeparator = options.roleSeparator ?? ', '
  const roleLabel = (id: string): string => options.roles?.[id] ?? id
  const edges: FlowDocument['edges'] = []
  spec.transitions.forEach((transition, index) => {
    const targets = [transition.to, ...normalizeFrom(transition.from)]
    for (const value of targets) {
      if (!known.has(value)) {
        throw new Error(
          `createStateMachine: transitions[${index}] references the unknown state "${value}"`
        )
      }
    }
    // The action is one label line; roles share a second one, the guard gets a third of its own.
    const lines = [
      (transition.roles ?? []).map(roleLabel).join(roleSeparator),
      transition.visibleOn?.trim() ?? ''
    ].filter(Boolean)
    const label = transition.label?.trim() || transition.action.trim()
    normalizeFrom(transition.from).forEach((from, branch) => {
      edges.push({
        id: `transition-${index}-${branch}`,
        source: { node: from, port: 'out' },
        target: { node: transition.to, port: 'in' },
        router: 'bezier',
        // Multi-source branches converge on one junction: render the label once on the primary branch.
        label: branch === 0 ? label || undefined : undefined,
        labelLines: branch === 0 ? lines : undefined,
        groupId: `transition-${index}`,
        accent: transition.action.trim() ? undefined : 'danger'
      })
    })
  })

  if (!store.nodeTypes.has(STATE_NODE_TYPE)) {
    store.nodeTypes.define(stateNodeType('LR', options.stateTypeLabel))
  }

  const initialPorts = statePorts(options.direction ?? 'LR')
  store.load({
    version: 1,
    nodes: states.map((state) => ({
      id: state.value,
      type: STATE_NODE_TYPE,
      label: state.label,
      position: { x: 0, y: 0 },
      ports: initialPorts,
      ...measureNode(state.label)
    })),
    edges
  })

  const layout = layoutStore(store, {
    recordHistory: false,
    options: {
      direction: options.direction ?? 'LR',
      autoSwitchWidth:
        options.direction === undefined && options.containerWidth !== undefined
          ? options.containerWidth / MIN_FIT_SCALE
          : undefined,
      rootIds: [spec.initial]
    }
  })

  const resolvedPorts = statePorts(layout.direction)
  const nodeType = stateNodeType(layout.direction, options.stateTypeLabel)
  const unreachable = new Set(layout.unreachable)
  const isLR = layout.direction === 'LR'

  const primaryCenterOf = (nodeId: string): number => {
    const node = store.getNode(nodeId)
    if (!node) return 0
    return isLR ? node.position.x + node.width / 2 : node.position.y + node.height / 2
  }

  store.transaction(
    () => {
      for (const state of states) {
        const patch: {
          ports?: readonly PortDefinition[]
          appearance?: {
            stroke?: 'solid' | 'dashed'
            accent?: 'primary' | 'warning'
            badge?: string
          }
        } = {}
        if (layout.direction !== (options.direction ?? 'LR')) {
          patch.ports = resolvedPorts
        }
        if (state.value === spec.initial) {
          patch.appearance = { accent: 'primary', badge: options.badges?.initial ?? 'Initial' }
        } else if (unreachable.has(state.value)) {
          patch.appearance = {
            stroke: 'dashed',
            accent: 'warning',
            badge: options.badges?.unreachable ?? 'Unreachable'
          }
        }
        if (patch.ports || patch.appearance) {
          store.updateNode(state.value, patch)
        }
      }

      // Wire corridor-routed edges (feedback loops, skip edges, outer multi-source branches)
      // through the matching side port (`back` on positive side, `alt` on negative side) whenever
      // the corridor enters/leaves orthogonally at the node's center, avoiding any diagonal crossing.
      for (const [edgeId, side] of layout.corridorSides) {
        const edge = store.getEdge(edgeId)
        if (!edge) continue
        const sidePort = side === 'positive' ? 'back' : 'alt'
        const pts = edge.waypoints ?? []
        const first = pts[0]
        const last = edge.junction ?? pts.at(-1)
        const srcAligned =
          first !== undefined &&
          Math.abs((isLR ? first.x : first.y) - primaryCenterOf(edge.source.node)) < 1.5
        const tgtAligned =
          last !== undefined &&
          Math.abs((isLR ? last.x : last.y) - primaryCenterOf(edge.target.node)) < 1.5

        store.updateEdge(edgeId, {
          source: { node: edge.source.node, port: srcAligned ? sidePort : edge.source.port },
          target: { node: edge.target.node, port: tgtAligned ? sidePort : edge.target.port },
          router: 'orthogonal'
        })
      }

      // Adjacent multi-source convergence groups also use clean orthogonal routing into their junction.
      for (const edgeId of layout.junctions.keys()) {
        if (layout.corridorSides.has(edgeId)) continue
        store.updateEdge(edgeId, { router: 'orthogonal' })
      }
    },
    { recordHistory: false }
  )

  return { store, layout, unreachable: layout.unreachable, nodeType }
}

/** A state with its display name resolved. */
interface ResolvedState {
  value: string
  label: string
}

const normalizeStates = (states: StateMachineSpec['states']): ResolvedState[] => {
  const seen = new Set<string>()
  return states.map((state) => {
    const normalized = typeof state === 'string' ? { value: state } : state
    if (seen.has(normalized.value)) {
      throw new Error(`createStateMachine: the state "${normalized.value}" is listed twice`)
    }
    seen.add(normalized.value)
    return { value: normalized.value, label: normalized.label ?? normalized.value }
  })
}

const normalizeFrom = (from: string | readonly string[]): string[] => [
  ...new Set(typeof from === 'string' ? [from] : from)
]

/** Nodes are sized to their label, so a diagram of short state names stays compact. */
const measureNode = (label: string): { width: number; height: number } => {
  let ems = 0
  for (const char of label) ems += (char.codePointAt(0) ?? 0) > 0x2e7f ? 1 : 0.6
  return {
    width: Math.min(
      MAX_NODE_WIDTH,
      Math.max(MIN_NODE_WIDTH, Math.ceil(ems * LABEL_SIZE) + NODE_PADDING)
    ),
    height: NODE_HEIGHT
  }
}
