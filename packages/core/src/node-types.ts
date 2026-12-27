import type { NodeTypeDefinition } from './types'

export class NodeTypeRegistry {
  readonly #types = new Map<string, NodeTypeDefinition>()

  constructor(definitions: readonly NodeTypeDefinition[] = defaultNodeTypes) {
    for (const definition of definitions) this.define(definition)
  }

  define(definition: NodeTypeDefinition): void {
    this.#types.set(definition.type, definition)
  }

  get(type: string): NodeTypeDefinition | undefined {
    return this.#types.get(type)
  }

  list(): NodeTypeDefinition[] {
    return [...this.#types.values()]
  }
}

/** Ports of a flow: `in` at the top, `out` at the bottom, so the chart flows downwards. */
export const defaultNodeTypes: readonly NodeTypeDefinition[] = [
  {
    type: 'start',
    label: '开始',
    shape: 'pill',
    width: 120,
    height: 48,
    ports: [{ id: 'out', x: 0.5, y: 1, direction: 'down' }]
  },
  {
    type: 'step',
    label: '步骤',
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
    label: '判断',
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
    label: '结束',
    shape: 'pill',
    width: 120,
    height: 48,
    ports: [{ id: 'in', x: 0.5, y: 0, direction: 'up' }]
  }
]
