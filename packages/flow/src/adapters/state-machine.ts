import { FlowStore, NodeTypeRegistry, type FlowDocument, type NodeTypeDefinition } from '../core'
import { layoutStore, type LayoutDirection, type LayoutResult } from '../layout'

/**
 * A state machine in the shape workbenches already keep them in: a list of states, the initial one,
 * and transitions between them. `createStateMachine` turns it into a laid-out `FlowStore`, so a
 * product only has to hand over its own data — nothing has to be positioned by hand.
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
  /** Container width in CSS pixels. The LR layout is kept as long as it fits at 85% or larger; otherwise it switches to TB. */
  containerWidth?: number
  /** Forces a direction; by default it follows `containerWidth`. */
  direction?: LayoutDirection
  /** Badges for the derived states. Pass `''` to hide one. */
  badges?: { initial?: string; unreachable?: string }
}

export interface StateMachineModel {
  store: FlowStore
  layout: LayoutResult
  /** State values no transition reaches, in declaration order. */
  unreachable: readonly string[]
  /** The node type the states use, with ports for the direction the layout picked. */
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

/** Ports of a state for one direction: `in` and `out` along the flow, `back` where feedback loops leave and return. */
export const stateNodeType = (direction: LayoutDirection): NodeTypeDefinition =>
  direction === 'TB'
    ? {
        type: STATE_NODE_TYPE,
        label: '状态',
        shape: 'rounded',
        width: 120,
        height: NODE_HEIGHT,
        ports: [
          { id: 'in', x: 0.5, y: 0, direction: 'up' },
          { id: 'out', x: 0.5, y: 1, direction: 'down' },
          { id: 'back', x: 1, y: 0.5, direction: 'right' }
        ]
      }
    : {
        type: STATE_NODE_TYPE,
        label: '状态',
        shape: 'rounded',
        width: 120,
        height: NODE_HEIGHT,
        ports: [
          { id: 'in', x: 0, y: 0.5, direction: 'left' },
          { id: 'out', x: 1, y: 0.5, direction: 'right' },
          { id: 'back', x: 0.5, y: 1, direction: 'down' }
        ]
      }

/** A fresh store holding nothing but the state machine. */
export const createStateMachine = (
  spec: StateMachineSpec,
  options: StateMachineOptions = {}
): StateMachineModel =>
  applyStateMachine(new FlowStore({ nodeTypes: new NodeTypeRegistry([]) }), spec, options)

/**
 * Replaces the contents of `store` with the state machine, laid out. The store keeps its node type
 * registry, which gains the `state` type. History is cleared: a derived diagram has nothing to undo.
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
      (transition.roles ?? []).map(roleLabel).join('、'),
      transition.visibleOn?.trim() ?? ''
    ].filter(Boolean)
    const label = transition.label?.trim() || transition.action.trim()
    normalizeFrom(transition.from).forEach((from, branch) => {
      edges.push({
        id: `transition-${index}-${branch}`,
        source: { node: from, port: 'out' },
        target: { node: transition.to, port: 'in' },
        router: 'bezier',
        label: label || undefined,
        labelLines: lines,
        groupId: `transition-${index}`,
        accent: transition.action.trim() ? undefined : 'danger'
      })
    })
  })

  store.nodeTypes.define(stateNodeType('LR'))
  store.load({
    version: 1,
    nodes: states.map((state) => ({
      id: state.value,
      type: STATE_NODE_TYPE,
      label: state.label,
      position: { x: 0, y: 0 },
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
  const nodeType = stateNodeType(layout.direction)
  store.nodeTypes.define(nodeType)

  const unreachable = new Set(layout.unreachable)
  store.transaction(() => {
    // Feedback loops leave and return through the `back` ports and follow the layout's lanes.
    for (const edgeId of layout.feedbackEdges) {
      const edge = store.getEdge(edgeId)
      if (edge) {
        store.updateEdge(edgeId, {
          source: { node: edge.source.node, port: 'back' },
          target: { node: edge.target.node, port: 'back' },
          router: 'orthogonal'
        })
      }
    }
    for (const state of states) {
      if (state.value === spec.initial) {
        store.updateNode(state.value, {
          appearance: { accent: 'primary', badge: options.badges?.initial ?? '初始' }
        })
      } else if (unreachable.has(state.value)) {
        store.updateNode(state.value, {
          appearance: {
            stroke: 'dashed',
            accent: 'warning',
            badge: options.badges?.unreachable ?? '不可达'
          }
        })
      }
    }
  })
  store.clearHistory()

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
