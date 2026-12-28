import { describe, expect, it } from 'vitest'

import { buildFrame, FlowStore } from '../../core'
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

  it('draws node appearance and edge accents, with colors coming from the theme', () => {
    const store = new FlowStore()
    const a = store.addNode({
      id: 'a',
      type: 'step',
      label: '草稿',
      position: { x: 40, y: 40 },
      appearance: { accent: 'primary' }
    })
    const b = store.addNode({
      id: 'b',
      type: 'step',
      label: '废弃',
      position: { x: 260, y: 40 },
      appearance: { stroke: 'dashed', accent: 'warning', badge: '没有流转能到这里' }
    })
    const c = store.addNode({ id: 'c', type: 'step', label: '完成', position: { x: 40, y: 200 } })
    store.addEdge({ source: { node: a.id, port: 'out' }, target: { node: c.id, port: 'in' } })
    const invalid = store.addEdge({
      source: { node: a.id, port: 'out' },
      target: { node: b.id, port: 'in' },
      accent: 'danger'
    })

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    // One accent overridden, the others left at their defaults.
    const renderer = new SvgRenderer(svg, {
      nodeTypes: store.nodeTypes,
      theme: { accent: { danger: '#ff0000' } }
    })
    renderer.render(
      buildFrame(store, {
        size: { width: 800, height: 600 },
        dpr: 1,
        overlay: { connecting: null, marquee: null }
      })
    )

    // The shape is the first child of a node group.
    const shapeOf = (id: string) => svg.querySelector(`[data-node-id="${id}"] > :first-child`)
    expect(shapeOf(a.id)?.getAttribute('stroke')).toBe('#18a058')
    expect(shapeOf(b.id)?.getAttribute('stroke')).toBe('#f0a020')
    // Dashes are divided by the zoom so they stay constant on screen; zoom is 1 here.
    expect(shapeOf(b.id)?.getAttribute('stroke-dasharray')).toBe('4 3')
    expect(shapeOf(c.id)?.getAttribute('stroke')).not.toBe('#18a058')
    expect(shapeOf(c.id)?.getAttribute('stroke-dasharray')).toBeNull()
    expect(
      svg.querySelector(`[data-node-id="${b.id}"] [data-part="badge"] text`)?.textContent
    ).toBe('没有流转能到这里')
    expect(
      svg.querySelector(`[data-node-id="${a.id}"] [data-part="badge"]`)?.getAttribute('visibility')
    ).toBe('hidden')

    // The edge group holds the background-colored casing first, the visible path second.
    const pathOf = (edgeId: string) =>
      [...svg.querySelectorAll(`[data-edge-id="${edgeId}"] path`)][1]?.getAttribute('stroke')
    expect(pathOf(invalid.id)).toBe('#ff0000')
  })

  it('announces a static frame as one image and an interactive one as a group of buttons', () => {
    const store = new FlowStore()
    store.addNode({ id: 'a', type: 'step', label: '开始', position: { x: 40, y: 40 } })
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const renderer = new SvgRenderer(svg, { nodeTypes: store.nodeTypes })
    const view = {
      size: { width: 800, height: 600 },
      dpr: 1,
      overlay: { connecting: null, marquee: null }
    }

    renderer.render(
      buildFrame(store, { ...view, interactive: false, ariaLabel: 'State machine: 1 state' })
    )
    expect(svg.getAttribute('role')).toBe('img')
    expect(svg.getAttribute('aria-label')).toBe('State machine: 1 state')
    const group = svg.querySelector('[data-node-id="a"]')
    expect(group?.getAttribute('role')).toBeNull()
    expect(group?.getAttribute('aria-label')).toBeNull()

    // The same renderer switches back once the frame becomes interactive again.
    renderer.render(buildFrame(store, view))
    expect(svg.getAttribute('role')).toBe('group')
    expect(group?.getAttribute('role')).toBe('button')
    expect(group?.getAttribute('aria-label')).toBe('开始')

    // Hot-updating theme updates SVG colors without reconstructing the renderer.
    renderer.setTheme({ background: '#112233' })
    renderer.render(buildFrame(store, view))
    expect(svg.querySelector('rect')?.getAttribute('fill')).toBe('#112233')
    renderer.dispose()
  })
})
