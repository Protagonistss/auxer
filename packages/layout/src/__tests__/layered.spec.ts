import { FlowStore } from '@auxer/core'
import { describe, expect, it } from 'vitest'

import { layoutStore } from '../apply'
import { computeLayeredLayout } from '../layered'
import { createLayoutWorker, deserializeLayoutResult, serializeLayoutResult } from '../worker'

describe('computeLayeredLayout', () => {
  it('assigns longest-path ranks, detects feedback edges and marks unreachable nodes', () => {
    const result = computeLayeredLayout(
      {
        nodes: [
          { id: 'draft', width: 120, height: 48 },
          { id: 'review', width: 120, height: 48 },
          { id: 'done', width: 120, height: 48 },
          { id: 'orphan', width: 120, height: 48 }
        ],
        edges: [
          { id: 'e1', source: 'draft', target: 'review' },
          { id: 'e2', source: 'review', target: 'done' },
          { id: 'e3', source: 'review', target: 'draft' }
        ]
      },
      { direction: 'LR', rootIds: ['draft'] }
    )

    expect(result.direction).toBe('LR')
    expect([...result.feedbackEdges]).toEqual(['e3'])
    expect(result.unreachable).toEqual(['orphan'])
    expect(result.waypoints.get('e3')).toHaveLength(2)

    const draft = result.positions.get('draft')
    const review = result.positions.get('review')
    const done = result.positions.get('done')
    const orphan = result.positions.get('orphan')
    expect(draft && review && done && orphan).toBeTruthy()
    expect((draft?.x ?? 0) < (review?.x ?? 0)).toBe(true)
    expect((review?.x ?? 0) < (done?.x ?? 0)).toBe(true)
    expect((done?.x ?? 0) < (orphan?.x ?? 0)).toBe(true)
  })

  it('switches from LR to TB when the horizontal width exceeds autoSwitchWidth', () => {
    const result = computeLayeredLayout(
      {
        nodes: [
          { id: 'a', width: 160, height: 48 },
          { id: 'b', width: 160, height: 48 },
          { id: 'c', width: 160, height: 48 }
        ],
        edges: [
          { id: 'e1', source: 'a', target: 'b' },
          { id: 'e2', source: 'b', target: 'c' }
        ]
      },
      { direction: 'LR', autoSwitchWidth: 400 }
    )

    expect(result.direction).toBe('TB')
    expect((result.positions.get('a')?.y ?? 0) < (result.positions.get('b')?.y ?? 0)).toBe(true)
  })

  it('applies layout positions and feedback waypoints directly to a FlowStore', () => {
    const store = new FlowStore()
    const a = store.addNode({ id: 'a', type: 'step', position: { x: 0, y: 0 } })
    const b = store.addNode({ id: 'b', type: 'step', position: { x: 0, y: 0 } })
    store.connect({ node: a.id, port: 'out' }, { node: b.id, port: 'in' })
    const back = store.connect({ node: b.id, port: 'out' }, { node: a.id, port: 'in' })
    store.clearHistory()

    const result = layoutStore(store, {
      options: { direction: 'TB', rootIds: ['a'] },
      recordHistory: false
    })

    expect(result.feedbackEdges.has(back?.id ?? '')).toBe(true)
    expect((store.getNode('a')?.position.y ?? 0) < (store.getNode('b')?.position.y ?? 0)).toBe(true)
    expect(store.getEdge(back?.id ?? '')?.waypoints).toHaveLength(2)
    expect(store.canUndo).toBe(false)
  })

  it('converges multi-source grouped edges into one shared junction and round-trips through worker serialization', async () => {
    const graph = {
      nodes: [
        { id: 'draft', width: 120, height: 48 },
        { id: 'review', width: 120, height: 48 },
        { id: 'closed', width: 120, height: 48 }
      ],
      edges: [
        { id: 'e1', source: 'draft', target: 'review' },
        { id: 'c1', source: 'draft', target: 'closed', groupId: 'cancel', labelWidth: 64 },
        { id: 'c2', source: 'review', target: 'closed', groupId: 'cancel', labelWidth: 64 }
      ]
    }
    const result = computeLayeredLayout(graph, { direction: 'LR', rootIds: ['draft'] })
    const j1 = result.junctions.get('c1')
    const j2 = result.junctions.get('c2')
    expect(j1).toBeDefined()
    expect(j1).toEqual(j2)

    const roundTrip = deserializeLayoutResult(serializeLayoutResult(result))
    expect(roundTrip.junctions.get('c1')).toEqual(j1)

    const client = createLayoutWorker()
    const asyncResult = await client.run(graph, { direction: 'LR', rootIds: ['draft'] })
    expect(asyncResult.junctions.get('c1')).toEqual(j1)
    client.dispose()
  })
})
