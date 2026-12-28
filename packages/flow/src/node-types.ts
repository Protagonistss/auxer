import type { NodeTypeDefinition } from './types'

export type NodeTypeRegistryListener = () => void

export class NodeTypeRegistry {
  readonly #types = new Map<string, NodeTypeDefinition>()
  readonly #listeners = new Set<NodeTypeRegistryListener>()

  constructor(definitions: readonly NodeTypeDefinition[] = defaultNodeTypes) {
    for (const definition of definitions) this.#types.set(definition.type, definition)
  }

  define(definition: NodeTypeDefinition): void {
    this.#types.set(definition.type, definition)
    this.#notify()
  }

  has(type: string): boolean {
    return this.#types.has(type)
  }

  remove(type: string): boolean {
    if (!this.#types.delete(type)) return false
    this.#notify()
    return true
  }

  get(type: string): NodeTypeDefinition | undefined {
    return this.#types.get(type)
  }

  list(): NodeTypeDefinition[] {
    return [...this.#types.values()]
  }

  /** Subscribe to type definition additions, updates and removals. Returns an unsubscribe callback. */
  subscribe(listener: NodeTypeRegistryListener): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  #notify(): void {
    for (const listener of this.#listeners) listener()
  }
}

/** Ports of a flow: `in` at the top, `out` at the bottom, so the chart flows downwards. */
export const defaultNodeTypes: readonly NodeTypeDefinition[] = [
  {
    type: 'start',
    label: 'Start',
    shape: 'pill',
    width: 120,
    height: 48,
    ports: [{ id: 'out', x: 0.5, y: 1, direction: 'down' }]
  },
  {
    type: 'step',
    label: 'Step',
    shape: 'rounded',
    width: 160,
    height: 64,
    ports: [
      { id: 'in', x: 0.5, y: 0, direction: 'up' },
      { id: 'out', x: 0.5, y: 1, direction: 'down' }
    ]
  },
  {
    type: 'decision',
    label: 'Decision',
    shape: 'diamond',
    width: 150,
    height: 80,
    ports: [
      { id: 'in', x: 0.5, y: 0, direction: 'up' },
      { id: 'out', x: 0.5, y: 1, direction: 'down' },
      { id: 'alt', x: 1, y: 0.5, direction: 'right' }
    ]
  },
  {
    type: 'end',
    label: 'End',
    shape: 'pill',
    width: 120,
    height: 48,
    ports: [{ id: 'in', x: 0.5, y: 0, direction: 'up' }]
  }
]
