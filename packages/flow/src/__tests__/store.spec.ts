import { describe, expect, it, vi } from 'vitest'

import { FlowStore, type Change } from '../store'
import { createRandomFlow } from '../testing'

const setup = () => {
  const store = new FlowStore()
  const a = store.addNodeAt('step', { x: 180, y: 132 })
  const b = store.addNodeAt('step', { x: 480, y: 332 })
  store.clearHistory()
  return { store, a, b }
}

describe('FlowStore nodes', () => {
  it('creates nodes from their type definition, centered on the requested point', () => {
    const { store, a } = setup()

    expect(a.type).toBe('step')
    expect(a.label).toBe('Step')
    expect(a.width).toBe(160)
    expect(a.position).toEqual({ x: 100, y: 100 })
    expect(store.nodes.size).toBe(2)
    expect(store.rectOf(a.id)).toEqual({ x: 100, y: 100, width: 160, height: 64 })
  })

  it('rejects unknown node types and duplicate ids', () => {
    const store = new FlowStore()

    expect(() => store.addNodeAt('nope', { x: 0, y: 0 })).toThrow(/unknown node type/)
    store.addNode({ type: 'step', position: { x: 0, y: 0 }, id: 'n1' })
    expect(() => store.addNode({ type: 'step', position: { x: 0, y: 0 }, id: 'n1' })).toThrow(
      /duplicate/
    )
    expect(store.nodes.size).toBe(1)
  })

  it('exposes ports as world points', () => {
    const { store, a } = setup()

    expect(store.portPoint({ node: a.id, port: 'out' })).toEqual({ x: 180, y: 164 })
    expect(store.portPoint({ node: a.id, port: 'nope' })).toBeNull()
    expect(store.portPoint({ node: 'missing', port: 'out' })).toBeNull()
  })
})

describe('FlowStore history', () => {
  it('undoes and redoes a property change', () => {
    const { store, a } = setup()
    store.updateNode(a.id, { label: 'changed' })
    expect(store.getNode(a.id)?.label).toBe('changed')

    expect(store.undo()).toBe(true)
    expect(store.getNode(a.id)?.label).toBe('Step')
    expect(store.canUndo).toBe(false)
    expect(store.canRedo).toBe(true)

    expect(store.redo()).toBe(true)
    expect(store.getNode(a.id)?.label).toBe('changed')
    expect(store.canRedo).toBe(false)
  })

  it('records a whole drag as a single history entry, whatever the number of moves', () => {
    const { store, a, b } = setup()
    store.setSelection([a.id, b.id])
    store.clearHistory()

    store.begin()
    for (let step = 1; step <= 25; step++) {
      store.setNodePositions([
        [a.id, { x: 100 + step, y: 100 + step }],
        [b.id, { x: 400 + step, y: 300 + step }]
      ])
    }
    store.commit()

    expect(store.getNode(a.id)?.position).toEqual({ x: 125, y: 125 })
    store.undo()
    expect(store.getNode(a.id)?.position).toEqual({ x: 100, y: 100 })
    expect(store.getNode(b.id)?.position).toEqual({ x: 400, y: 300 })
    expect(store.canUndo).toBe(false)
    store.redo()
    expect(store.getNode(b.id)?.position).toEqual({ x: 425, y: 325 })
  })

  it('rolls a transaction back when it is cancelled or throws', () => {
    const { store, a } = setup()
    const before = store.toDocument()

    store.begin()
    store.updateNode(a.id, { label: 'gone soon' })
    store.addNodeAt('end', { x: 0, y: 0 })
    store.cancel()
    expect(store.toDocument()).toEqual(before)

    expect(() =>
      store.transaction(() => {
        store.updateNode(a.id, { label: 'never happens' })
        throw new Error('boom')
      })
    ).toThrow('boom')
    expect(store.toDocument()).toEqual(before)
    expect(store.canUndo).toBe(false)
  })

  it('removes the edges of a removed node and restores everything on undo', () => {
    const { store, a, b } = setup()
    const edge = store.connect({ node: a.id, port: 'out' }, { node: b.id, port: 'in' })
    if (!edge) throw new Error('expected the edge to be created')

    expect(store.removeNode(a.id)).toBe(true)
    expect(store.nodes.size).toBe(1)
    expect(store.edges.size).toBe(0)

    store.undo()
    expect(store.getNode(a.id)).toEqual(a)
    expect(store.getNode(b.id)).toEqual(b)
    expect(store.getEdge(edge.id)).toEqual(edge)
  })

  it('forgets the redo stack once something new happens', () => {
    const { store, a } = setup()
    store.updateNode(a.id, { label: 'one' })
    store.undo()
    store.updateNode(a.id, { label: 'two' })
    expect(store.canRedo).toBe(false)
  })
})

describe('FlowStore edges', () => {
  it('connects existing ports of two different nodes once', () => {
    const { store, a, b } = setup()
    const source = { node: a.id, port: 'out' }
    const target = { node: b.id, port: 'in' }

    expect(store.connect(source, target)).not.toBeNull()
    expect(store.connect(source, target)).toBeNull()
    expect(store.connect({ node: a.id, port: 'out' }, { node: a.id, port: 'in' })).toBeNull()
    expect(store.connect({ node: a.id, port: 'nope' }, target)).toBeNull()
    expect(store.connect(source, { node: b.id, port: 'nope' })).toBeNull()
    expect(store.edges.size).toBe(1)
    expect(store.connectedEdges(a.id)).toHaveLength(1)
    expect(store.connectedEdges(b.id)).toHaveLength(1)
  })

  it('undoes removing an edge', () => {
    const { store, a, b } = setup()
    const edge = store.connect({ node: a.id, port: 'out' }, { node: b.id, port: 'in' })
    if (!edge) throw new Error('expected the edge to be created')

    expect(store.removeEdge(edge.id)).toBe(true)
    expect(store.edges.size).toBe(0)
    store.undo()
    expect(store.getEdge(edge.id)).toEqual(edge)
  })
})

describe('FlowStore selection', () => {
  it('ignores unknown ids and deletes what is selected', () => {
    const { store, a, b } = setup()
    const edge = store.connect({ node: a.id, port: 'out' }, { node: b.id, port: 'in' })
    if (!edge) throw new Error('expected the edge to be created')

    store.setSelection([a.id, 'ghost'])
    expect([...store.selection]).toEqual([a.id])
    store.addToSelection([b.id])
    store.toggleInSelection(a.id)
    expect([...store.selection]).toEqual([b.id])

    store.selectAll()
    expect(store.selection.size).toBe(3)
    expect(store.deleteSelection()).toBe(3)
    expect(store.nodes.size).toBe(0)
    expect(store.edges.size).toBe(0)
    expect(store.selection.size).toBe(0)
    expect(store.getEdge(edge.id)).toBeUndefined()
  })

  it('drops a removed node from the selection and from the hover', () => {
    const { store, a } = setup()
    store.setSelection([a.id])
    store.setHover({ kind: 'node', id: a.id })

    store.removeNode(a.id)
    expect(store.selection.size).toBe(0)
    expect(store.hover).toBeNull()
  })
})

describe('FlowStore documents and queries', () => {
  it('round-trips through a document and resets the history', () => {
    const { store, a, b } = setup()
    store.connect({ node: a.id, port: 'out' }, { node: b.id, port: 'in' })
    store.panBy(10, 10)
    const document = store.toDocument()

    const restored = new FlowStore()
    restored.load(JSON.parse(JSON.stringify(document)) as typeof document)
    expect(restored.toDocument()).toEqual(document)
    expect(restored.canUndo).toBe(false)

    restored.removeNode(a.id)
    restored.load(document)
    expect(restored.canUndo).toBe(false)
    expect(restored.toDocument()).toEqual(document)
  })

  it('finds the nodes in an area, also after they moved', () => {
    const { store, a, b } = setup()

    expect(
      store.queryNodes({ x: 0, y: 0, width: 300, height: 300 }).map((node) => node.id)
    ).toEqual([a.id])
    store.updateNode(b.id, { position: { x: 150, y: 150 } })
    expect(
      store
        .queryNodes({ x: 0, y: 0, width: 300, height: 300 })
        .map((node) => node.id)
        .toSorted()
    ).toEqual([a.id, b.id].toSorted())
    expect(store.contentBounds()).toEqual({ x: 100, y: 100, width: 210, height: 114 })
  })

  it('caches edge geometry per edge and only invalidates edges attached to moved nodes', () => {
    const { store, a, b } = setup()
    const c = store.addNodeAt('step', { x: 800, y: 132 })
    const d = store.addNodeAt('step', { x: 800, y: 332 })
    const ab = store.connect({ node: a.id, port: 'out' }, { node: b.id, port: 'in' })
    const cd = store.connect({ node: c.id, port: 'out' }, { node: d.id, port: 'in' })
    if (!ab || !cd) throw new Error('expected edges to be created')

    const abFirst = store.edgeGeometry(ab.id)
    const cdFirst = store.edgeGeometry(cd.id)
    store.panBy(100, 0)
    store.setSelection([a.id])
    expect(store.edgeGeometry(ab.id)).toBe(abFirst)
    expect(store.edgeGeometry(cd.id)).toBe(cdFirst)

    // Moving node A invalidates edge AB, but leaves unrelated edge CD cached.
    store.updateNode(a.id, { position: { x: 120, y: 100 } })
    const abSecond = store.edgeGeometry(ab.id)
    expect(abSecond).not.toBe(abFirst)
    expect(abSecond?.start).toEqual({ x: 200, y: 164 })
    expect(store.edgeGeometry(cd.id)).toBe(cdFirst)
  })

  it('queries edges spatially and supports updateEdge, waypoints and applyLayout', () => {
    const { store, a, b } = setup()
    const edge = store.connect({ node: a.id, port: 'out' }, { node: b.id, port: 'in' })
    if (!edge) throw new Error('expected edge')

    expect(store.incomingEdges(b.id).map((e) => e.id)).toEqual([edge.id])
    expect(store.outgoingEdges(a.id).map((e) => e.id)).toEqual([edge.id])

    store.updateEdge(edge.id, {
      label: '提交',
      labelLines: ['审批人'],
      waypoints: [{ x: 300, y: 220 }]
    })
    const geo = store.edgeGeometry(edge.id)
    expect(geo?.kind).toBe('polyline')
    expect(geo?.label).toBe('提交')
    expect(geo?.labelLines).toEqual(['审批人'])
    expect(store.queryEdges({ x: 280, y: 200, width: 40, height: 40 }).map((e) => e.id)).toEqual([
      edge.id
    ])
    expect(store.queryEdges({ x: 2000, y: 2000, width: 50, height: 50 })).toEqual([])

    store.clearHistory()
    store.applyLayout(
      [
        [a.id, { x: 0, y: 0 }],
        [b.id, { x: 0, y: 200 }]
      ],
      { recordHistory: false }
    )
    expect(store.getNode(a.id)?.position).toEqual({ x: 0, y: 0 })
    expect(store.canUndo).toBe(false)
  })
})

describe('FlowStore change notifications', () => {
  it('emits one change per kind after a transaction, listing the affected ids', () => {
    const { store, a, b } = setup()
    const changes: Change[] = []
    store.subscribe((change) => changes.push(change))

    store.transaction(() => {
      const c = store.addNodeAt('end', { x: 0, y: 0 })
      store.connect({ node: b.id, port: 'out' }, { node: c.id, port: 'in' })
      store.setSelection([a.id])
    })

    expect(changes.map((change) => change.type)).toEqual(['nodes', 'edges', 'selection', 'history'])
    expect(changes[0]?.ids).toEqual([expect.any(String)])
    expect(changes[1]?.ids).toHaveLength(1)
  })

  it('does not report no-ops', () => {
    const { store, a } = setup()
    const listener = vi.fn()
    store.subscribe(listener)

    store.setHover(null)
    store.updateNode(a.id, { label: a.label })
    store.clearSelection()
    expect(listener).not.toHaveBeenCalled()
  })
})

describe('createRandomFlow', () => {
  it('is deterministic and only wires ports that exist', () => {
    const first = createRandomFlow({ layers: 20, columns: 10 })
    const second = createRandomFlow({ layers: 20, columns: 10 })

    expect(first.nodes).toHaveLength(200)
    expect(first.nodes.map((node) => node.position)).toEqual(
      second.nodes.map((node) => node.position)
    )
    expect(first.edges.length).toBeGreaterThan(0)
    expect(first.edges.length).toBeLessThanOrEqual(190)

    const store = new FlowStore()
    store.load(first)
    for (const edge of store.edges.values()) {
      expect(store.portDefinition(edge.source)).toBeDefined()
      expect(store.portDefinition(edge.target)).toBeDefined()
      expect(store.edgeGeometry(edge.id)).not.toBeNull()
    }
  })
})

describe('FlowStore appearance', () => {
  it('keeps node appearance and edge accent as plain data, with history and a document round trip', () => {
    const store = new FlowStore()
    const appearance = { stroke: 'dashed', accent: 'warning', badge: '没有流转能到这里' } as const
    const a = store.addNode({ type: 'step', position: { x: 0, y: 0 }, appearance })
    const b = store.addNodeAt('step', { x: 300, y: 0 })
    const edge = store.addEdge({
      source: { node: a.id, port: 'out' },
      target: { node: b.id, port: 'in' },
      accent: 'danger'
    })
    store.clearHistory()

    expect(store.getNode(a.id)?.appearance).toEqual(appearance)
    expect(store.getEdge(edge.id)?.accent).toBe('danger')
    // Renderers read the accent off the geometry, so it must travel with it.
    expect(store.edgeGeometry(edge.id)?.accent).toBe('danger')

    // A change is one undo step; setting the same appearance again is a no-op.
    const changes: Change[] = []
    const unsubscribe = store.subscribe((change) => changes.push(change))
    store.updateNode(a.id, { appearance: { accent: 'primary' } })
    store.updateNode(a.id, { appearance: { accent: 'primary' } })
    unsubscribe()
    expect(changes.filter((change) => change.type === 'nodes')).toHaveLength(1)
    store.undo()
    expect(store.getNode(a.id)?.appearance).toEqual(appearance)
    store.redo()
    expect(store.getNode(a.id)?.appearance).toEqual({ accent: 'primary' })
    store.updateNode(a.id, { appearance: undefined })
    expect(store.getNode(a.id)?.appearance).toBeUndefined()
    store.updateEdge(edge.id, { accent: undefined })
    expect(store.getEdge(edge.id)?.accent).toBeUndefined()

    // Documents carry appearance as copies, in both directions.
    const tagged = store.addNode({
      type: 'step',
      position: { x: 0, y: 300 },
      appearance: { badge: 'x' }
    })
    const document = store.toDocument()
    const copy = document.nodes.find((node) => node.id === tagged.id)
    if (copy?.appearance) copy.appearance.badge = 'changed'
    expect(store.getNode(tagged.id)?.appearance?.badge).toBe('x')
    const restored = new FlowStore()
    restored.load(document)
    if (copy?.appearance) copy.appearance.badge = 'changed again'
    expect(restored.getNode(tagged.id)?.appearance?.badge).toBe('changed')
  })
})

describe('FlowStore edge ends', () => {
  it('moves an edge end to another node or port, keeping the per-node index and the history right', () => {
    const { store, a, b } = setup()
    const c = store.addNodeAt('step', { x: 180, y: 500 })
    const edge = store.addEdge({
      source: { node: a.id, port: 'out' },
      target: { node: b.id, port: 'in' }
    })
    store.clearHistory()

    store.updateEdge(edge.id, { target: { node: c.id, port: 'in' } })

    expect(store.getEdge(edge.id)?.target).toEqual({ node: c.id, port: 'in' })
    expect(store.connectedEdges(c.id).map((item) => item.id)).toEqual([edge.id])
    expect(store.connectedEdges(b.id)).toEqual([])
    // Moving a node the edge is no longer attached to does not redraw this edge's geometry.
    expect(() => store.updateEdge(edge.id, { source: { node: a.id, port: 'nope' } })).toThrow(
      /existing port/
    )
    store.undo()
    expect(store.getEdge(edge.id)?.target).toEqual({ node: b.id, port: 'in' })
    expect(store.connectedEdges(b.id).map((item) => item.id)).toEqual([edge.id])
  })
})

describe('FlowStore validation, transactions and reactivity', () => {
  it('validates documents before mutating state on load', () => {
    const { store, a } = setup()
    const before = store.toDocument()

    expect(() =>
      store.load({
        version: 1,
        nodes: [
          { id: 'x', type: 'unknown', label: 'X', position: { x: 0, y: 0 }, width: 100, height: 40 }
        ],
        edges: []
      })
    ).toThrow(/unknown node type/)

    expect(() =>
      store.load({
        version: 1,
        nodes: [
          { id: 'x', type: 'step', label: 'X', position: { x: 0, y: 0 }, width: 100, height: 40 }
        ],
        edges: [
          {
            id: 'e1',
            source: { node: 'x', port: 'out' },
            target: { node: 'missing', port: 'in' },
            router: 'bezier'
          }
        ]
      })
    ).toThrow(/missing node/)

    expect(() =>
      store.load({
        version: 1,
        nodes: [
          { id: 'x', type: 'step', label: 'X', position: { x: 0, y: 0 }, width: 100, height: 40 }
        ],
        edges: [
          {
            id: 'e1',
            source: { node: 'x', port: 'nope' },
            target: { node: 'x', port: 'in' },
            router: 'bezier'
          }
        ]
      })
    ).toThrow(/missing port/)

    // Failed load leaves the previous state intact.
    expect(store.getNode(a.id)).toBeDefined()
    expect(store.toDocument()).toEqual(before)
  })

  it('undoes multiple distinct mutations on the same node inside one transaction', () => {
    const { store, a } = setup()
    const original = { ...a, position: { ...a.position } }

    store.transaction(() => {
      store.updateNode(a.id, { label: 'First' })
      store.updateNode(a.id, { width: 280 })
      store.updateNode(a.id, { position: { x: 200, y: 200 } })
    })
    expect(store.getNode(a.id)).toMatchObject({
      label: 'First',
      width: 280,
      position: { x: 200, y: 200 }
    })

    store.undo()
    expect(store.getNode(a.id)).toMatchObject({
      label: original.label,
      width: original.width,
      position: original.position
    })
    store.redo()
    expect(store.getNode(a.id)).toMatchObject({
      label: 'First',
      width: 280,
      position: { x: 200, y: 200 }
    })

    // Updating and then deleting the same node in one transaction still restores it cleanly on undo.
    store.transaction(() => {
      store.updateNode(a.id, { position: { x: 300, y: 300 } })
      store.removeNode(a.id)
    })
    expect(store.getNode(a.id)).toBeUndefined()
    store.undo()
    expect(store.getNode(a.id)?.position).toEqual({ x: 200, y: 200 })
  })

  it('preserves outer transactions when recordHistory:false helpers run nested', () => {
    const { store, a, b } = setup()
    store.transaction(() => {
      store.updateNode(a.id, { label: 'Outer' })
      store.applyLayout([[b.id, { x: 600, y: 600 }]], { recordHistory: false })
      store.updateNode(b.id, { label: 'AfterLayout' })
    })
    expect(store.canUndo).toBe(true)
    store.undo()
    expect(store.getNode(a.id)?.label).toBe('Step')
    expect(store.getNode(b.id)?.label).toBe('Step')
    expect(store.getNode(b.id)?.position).toEqual({ x: 400, y: 300 })
  })

  it('deep-clones nested node data and invalidates edge geometry when nodeTypes change', () => {
    const { store, a, b } = setup()
    const payload = { nested: { count: 1 } }
    store.updateNode(a.id, { data: payload })
    payload.nested.count = 99
    expect((store.getNode(a.id)?.data as typeof payload | undefined)?.nested.count).toBe(1)

    const edge = store.connect({ node: a.id, port: 'out' }, { node: b.id, port: 'in' })
    if (!edge) throw new Error('expected edge')
    const before = store.edgeGeometry(edge.id)

    store.nodeTypes.define({
      type: 'step',
      label: 'Step',
      shape: 'rounded',
      width: 160,
      height: 64,
      ports: [
        { id: 'in', x: 0, y: 0.5, direction: 'left' },
        { id: 'out', x: 1, y: 0.5, direction: 'right' }
      ]
    })
    const after = store.edgeGeometry(edge.id)
    expect(after).not.toBe(before)
    expect(after?.start).toEqual({ x: 260, y: 132 })
  })

  it('marks structural node changes vs position-only drags', () => {
    const { store, a } = setup()
    const seen: Change[] = []
    store.subscribe((change) => {
      if (change.type === 'nodes') seen.push(change)
    })

    store.updateNode(a.id, { position: { x: 120, y: 120 } })
    expect(seen.at(-1)?.structural).toBeUndefined()

    store.updateNode(a.id, { width: 200 })
    expect(seen.at(-1)?.structural).toBe(true)
  })
})
