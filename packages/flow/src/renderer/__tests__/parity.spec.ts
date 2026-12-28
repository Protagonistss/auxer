import { describe, expect, it, vi } from 'vitest'

import { buildFrame, FlowStore } from '../../core'
import { createWorkflowSample } from '../../testing'
import { CanvasRenderer } from '../renderer'
import { SvgRenderer } from '../svg/renderer'

const SVG_NS = 'http://www.w3.org/2000/svg'

describe('Canvas and SVG backends', () => {
  it('draw the same texts for the same frame', async () => {
    const store = new FlowStore()
    store.load(createWorkflowSample('orthogonal'))
    // A badge is text too, so one node gets one.
    const first = [...store.nodes.values()][0]
    if (first) store.updateNode(first.id, { appearance: { accent: 'primary', badge: '初始' } })
    const frame = buildFrame(store, {
      size: { width: 800, height: 600 },
      dpr: 1,
      overlay: { connecting: null, marquee: null }
    })

    const svg = document.createElementNS(SVG_NS, 'svg')
    new SvgRenderer(svg, { nodeTypes: store.nodeTypes }).render(frame)
    const svgTexts = [...svg.querySelectorAll('text')]
      .map((text) => text.textContent ?? '')
      .filter(Boolean)

    // happy-dom has no canvas: the context draws nothing but remembers every text it is given.
    const canvasTexts: string[] = []
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () =>
        new Proxy(
          {},
          {
            get: (_target, property) =>
              property === 'measureText'
                ? (text: string) => ({ width: text.length * 7 })
                : property === 'fillText'
                  ? (text: string) => {
                      canvasTexts.push(text)
                    }
                  : () => undefined,
            set: () => true
          }
        ) as unknown as CanvasRenderingContext2D
    )
    try {
      const canvas = document.createElement('canvas')
      new CanvasRenderer(canvas, { nodeTypes: store.nodeTypes }).render(frame)
      // The static layer is cached offscreen; give it a frame in case it is painted lazily.
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    } finally {
      getContext.mockRestore()
    }

    expect([...new Set(canvasTexts)].toSorted()).toEqual([...new Set(svgTexts)].toSorted())
  })
})
