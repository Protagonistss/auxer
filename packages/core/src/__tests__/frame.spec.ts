import { describe, expect, it } from 'vitest'

import { buildFrame } from '../frame'
import { nodeRect } from '../geometry/node'
import { rectsIntersect } from '../math/rect'
import { FlowStore } from '../store'
import { createRandomFlow } from '../testing'

const view = {
  size: { width: 800, height: 600 },
  dpr: 2,
  overlay: { connecting: null, marquee: null }
}

describe('buildFrame', () => {
  it('only hands the renderer what the viewport can show', () => {
    const store = new FlowStore()
    store.load(createRandomFlow({ layers: 20, columns: 40 }))
    store.setViewport({ x: 0, y: 0, zoom: 1 })

    const frame = buildFrame(store, view)
    const area = { x: 0, y: 0, width: 800, height: 600 }
    const visible = [...store.nodes.values()].filter((node) => rectsIntersect(nodeRect(node), area))

    expect(frame.nodes).toHaveLength(visible.length)
    expect(visible.length).toBeGreaterThan(0)
    expect(visible.length).toBeLessThan(store.nodes.size)
    expect(frame.stats).toMatchObject({
      totalNodes: 800,
      visibleNodes: visible.length,
      totalEdges: store.edges.size
    })
    expect(frame.viewport).toEqual(store.viewport)
  })

  it('shows everything once zoomed out far enough', () => {
    const store = new FlowStore()
    store.load(createRandomFlow({ layers: 10, columns: 10 }))
    store.setViewport({ x: 0, y: 0, zoom: 0.05 })

    const frame = buildFrame(store, view)
    expect(frame.stats.visibleNodes).toBe(100)
    expect(frame.stats.visibleEdges).toBe(store.edges.size)
  })

  it('carries the overlay through', () => {
    const store = new FlowStore()
    const connecting = { from: { x: 1, y: 2 }, to: { x: 3, y: 4 } }

    const frame = buildFrame(store, {
      ...view,
      overlay: { connecting, marquee: { x: 0, y: 0, width: 10, height: 10 } }
    })
    expect(frame.overlay.connecting).toBe(connecting)
    expect(frame.overlay.marquee).toEqual({ x: 0, y: 0, width: 10, height: 10 })
  })
})
