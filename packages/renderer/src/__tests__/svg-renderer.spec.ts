import { buildFrame, FlowStore } from '@auxer/core'
import { describe, expect, it } from 'vitest'

import { buildSvgEdgePath, SvgRenderer } from '../svg/renderer'

describe('SvgRenderer', () => {
  it('renders nodes, rounded orthogonal edges, ARIA attributes and reconciles culled items', () => {
    const store = new FlowStore()
    const a = store.addNode({ id: 'a', type: 'step', label: '开始', position: { x: 40, y: 40 } })
    const b = store.addNode({ id: 'b', type: 'step', label: '结束', position: { x: 260, y: 200 } })
    const edge = store.addEdge({
      source: { node: a.id, port: 'out' },
      target: { node: b.id, port: 'in' },
      router: 'orthogonal',
      label: '流转'
    })
    store.setSelection([a.id])

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const renderer = new SvgRenderer(svg, { nodeTypes: store.nodeTypes })
    const frame = buildFrame(store, {
      size: { width: 800, height: 600 },
      dpr: 1,
      overlay: { connecting: null, marquee: null }
    })

    renderer.render(frame)
    expect(svg.querySelectorAll('[data-node-id]')).toHaveLength(2)
    expect(svg.querySelectorAll('[data-edge-id]')).toHaveLength(1)
    expect(svg.querySelector('[data-node-id="a"]')?.getAttribute('aria-label')).toBe('开始')
    // Single selected node shows 8 resize handles.
    expect(svg.querySelectorAll('[data-node-id="a"] [data-part="handles"] rect')).toHaveLength(8)

    const geo = store.edgeGeometry(edge.id)
    expect(geo).not.toBeNull()
    if (geo) expect(buildSvgEdgePath(geo, true)).toContain('Q ')

    // Pan far away so everything is culled from the SVG DOM.
    store.setViewport({ x: -5000, y: -5000, zoom: 1 })
    renderer.render(
      buildFrame(store, {
        size: { width: 800, height: 600 },
        dpr: 1,
        overlay: { connecting: null, marquee: null }
      })
    )
    expect(svg.querySelectorAll('[data-node-id]')).toHaveLength(0)

    renderer.dispose()
    expect(svg.children).toHaveLength(0)
  })
})
