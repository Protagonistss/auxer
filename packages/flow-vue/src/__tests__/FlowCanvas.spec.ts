import { FlowStore } from '@auxer/flow'
import { mount, type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'

import { provideFlow } from '../context'
import FlowCanvas, {
  type FlowCanvasHandle,
  type InteractionMode,
  type ViewportMode
} from '../FlowCanvas.vue'
import FlowEditor from '../FlowEditor.vue'
import { zhCN } from '../locale'

interface SetupOptions {
  interaction?: InteractionMode
  viewport?: ViewportMode
  inlineEdit?: boolean
  ariaLabel?: string
}

/** happy-dom lays nothing out, so the canvas pretends to be 800x600 and pointer capture is a no-op. */
beforeEach(() => {
  const rect = { x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, width: 800, height: 600 }
  HTMLElement.prototype.getBoundingClientRect = () => ({ ...rect, toJSON: () => rect }) as DOMRect
  HTMLElement.prototype.setPointerCapture ??= () => {}
  HTMLElement.prototype.hasPointerCapture ??= () => false
  HTMLElement.prototype.releasePointerCapture ??= () => {}
})

afterEach(() => {
  document.body.innerHTML = ''
})

function setup(options: SetupOptions = {}) {
  const store = new FlowStore()
  // Same geometry as the controller tests: A's "out" port sits at (180,164), B's "in" port at (480,300).
  const a = store.addNodeAt('step', { x: 180, y: 132 })
  const b = store.addNodeAt('step', { x: 480, y: 332 })
  store.clearHistory()

  const Host = defineComponent({
    setup() {
      provideFlow(store)
      return () => h(FlowCanvas, { store, backend: 'svg', ...options })
    }
  })
  const wrapper = mount(Host, { attachTo: document.body })
  const canvas = wrapper.findComponent(FlowCanvas)
  const surface = wrapper.find('.flow-surface')
  const pointer = (type: string, x: number, y: number) =>
    surface.trigger(type, { pointerId: 1, clientX: x, clientY: y, button: 0, buttons: 1 })
  return {
    store,
    wrapper,
    canvas,
    surface,
    pointer,
    handle: canvas.vm as unknown as FlowCanvasHandle,
    a,
    b
  }
}

/** The canvas paints on the next animation frame; roles and attributes are set while painting. */
const painted = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

const wheel = (surface: DOMWrapper<Element>, deltaY: number) => {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY })
  surface.element.dispatchEvent(event)
  return event
}

const lastPayload = (wrapper: VueWrapper, event: string) => wrapper.emitted(event)?.at(-1)?.[0]

describe('FlowCanvas viewport', () => {
  it("'free': the wheel zooms and is consumed", () => {
    const { store, surface } = setup()

    const event = wheel(surface, -120)

    expect(event.defaultPrevented).toBe(true)
    expect(store.viewport.zoom).not.toBe(1)
  })

  it("'fit': leaves the wheel to the page and keeps the viewport it computed", () => {
    const { store, surface, handle } = setup({ viewport: 'fit' })
    const fitted = { ...store.viewport }

    // The two nodes easily fit an 800x600 canvas, so the fit stays at 100% instead of blowing them up.
    expect(fitted.zoom).toBe(1)
    expect(handle.getSize()).toEqual({ width: 800, height: 600 })

    const event = wheel(surface, -120)

    expect(event.defaultPrevented).toBe(false)
    expect(store.viewport).toEqual(fitted)
  })

  it("'fit': follows the content when nodes come or go, but not when they merely move", () => {
    const { store } = setup({ viewport: 'fit' })
    // Content small enough to stay at 100%.
    const initial = store.viewport.zoom
    expect(initial).toBe(1)

    store.addNodeAt('step', { x: 5000, y: 5000 })
    expect(store.viewport.zoom).toBeLessThan(initial)

    const afterAdd = store.viewport.zoom
    const [firstId] = [...store.nodes.keys()]
    store.setNodePositions([[firstId, { x: 900, y: 900 }]])
    expect(store.viewport.zoom).toBe(afterAdd)
  })
})

describe('FlowCanvas interaction', () => {
  it("'edit': a click selects, and selection, hover and viewport changes are reported", async () => {
    const { canvas, handle, pointer, store, a } = setup()

    await pointer('pointerdown', 180, 120)
    await pointer('pointerup', 180, 120)
    await pointer('pointermove', 200, 120)
    handle.fitView()

    expect([...store.selection]).toEqual([a.id])
    expect(lastPayload(canvas, 'selectChange')).toEqual([a.id])
    expect(lastPayload(canvas, 'hoverChange')).toEqual({ kind: 'node', id: a.id })
    expect(lastPayload(canvas, 'viewportChange')).toEqual({
      x: expect.any(Number),
      y: expect.any(Number),
      zoom: expect.any(Number)
    })
  })

  it("'edit': dragging from one port to another connects them and reports the edge", async () => {
    const { canvas, pointer, store, a, b } = setup()

    await pointer('pointerdown', 180, 164)
    await pointer('pointermove', 480, 300)
    await pointer('pointerup', 480, 300)

    const edge = [...store.edges.values()][0]
    expect(edge).toMatchObject({
      source: { node: a.id, port: 'out' },
      target: { node: b.id, port: 'in' }
    })
    expect(canvas.emitted('connect')).toEqual([[edge]])
  })

  it("'edit': a double-click reports editRequest; the inline editor can be turned off", async () => {
    const withEditor = setup()

    await withEditor.surface.trigger('dblclick', { clientX: 180, clientY: 120, button: 0 })

    expect(withEditor.canvas.emitted('editRequest')).toEqual([
      [{ kind: 'node', id: withEditor.a.id }]
    ])
    expect(withEditor.wrapper.find('input.flow-inline-editor').exists()).toBe(true)
    withEditor.wrapper.unmount()

    const withoutEditor = setup({ inlineEdit: false })
    await withoutEditor.surface.trigger('dblclick', { clientX: 180, clientY: 120, button: 0 })

    expect(withoutEditor.canvas.emitted('editRequest')).toHaveLength(1)
    expect(withoutEditor.wrapper.find('input.flow-inline-editor').exists()).toBe(false)
  })

  it("'select': hovers and selects, but never edits", async () => {
    const { canvas, surface, pointer, store, a } = setup({ interaction: 'select' })

    await pointer('pointerdown', 180, 164)
    await pointer('pointermove', 480, 300)
    await pointer('pointerup', 480, 300)
    await surface.trigger('dblclick', { clientX: 180, clientY: 120, button: 0 })
    await pointer('pointerdown', 180, 120)
    await pointer('pointerup', 180, 120)

    expect(store.edges.size).toBe(0)
    expect(canvas.emitted('connect')).toBeUndefined()
    expect(canvas.emitted('editRequest')).toBeUndefined()
    expect(lastPayload(canvas, 'selectChange')).toEqual([a.id])
  })

  it("'none': is a static picture that ignores all input", async () => {
    const { canvas, surface, pointer, store } = setup({ interaction: 'none' })

    expect(surface.attributes('tabindex')).toBeUndefined()
    expect(surface.classes()).toContain('is-static')

    await pointer('pointerdown', 180, 120)
    await pointer('pointerup', 180, 120)
    await pointer('pointermove', 180, 120)

    expect(store.selection.size).toBe(0)
    expect(store.hover).toBeNull()
    expect(canvas.emitted('selectChange')).toBeUndefined()
    expect(canvas.emitted('hoverChange')).toBeUndefined()
    expect(document.activeElement).not.toBe(surface.element)
  })

  it("'none': the picture is announced as one image, with a summary unless the host provides one", async () => {
    const summary = setup({ interaction: 'none' })
    await painted()
    const svg = summary.wrapper.find('svg')
    expect(svg.attributes('role')).toBe('img')
    expect(svg.attributes('aria-label')).toBe('Flow chart: 2 nodes, 0 edges')

    const custom = setup({ interaction: 'none', ariaLabel: '订单状态机' })
    await painted()
    expect(custom.wrapper.find('svg').attributes('aria-label')).toBe('订单状态机')

    const interactive = setup({ interaction: 'select' })
    await painted()
    expect(interactive.wrapper.find('svg').attributes('role')).toBe('group')
  })

  it('works standalone without provideFlow() and hot-updates theme without recreating controller', async () => {
    const store = new FlowStore()
    store.addNodeAt('step', { x: 180, y: 132 })
    const theme = ref({ background: '#ffffff' })

    const wrapper = mount(
      defineComponent({
        setup() {
          return () => h(FlowCanvas, { store, backend: 'svg', theme: theme.value })
        }
      }),
      { attachTo: document.body }
    )

    const canvas = wrapper.findComponent(FlowCanvas)
    const handle = canvas.vm as unknown as FlowCanvasHandle
    const initialController = handle.getController()
    expect(initialController).not.toBeNull()

    theme.value = { background: '#202020' }
    await nextTick()
    await painted()

    expect(handle.getController()).toBe(initialController)
    expect(wrapper.find('svg rect').attributes('fill')).toBe('#202020')
    wrapper.unmount()
  })

  it('FlowEditor forwards events, localizes chrome and updates NodePalette reactively', async () => {
    const store = new FlowStore()
    const a = store.addNodeAt('step', { x: 180, y: 132 })
    store.clearHistory()

    const wrapper = mount(FlowEditor, {
      props: { store, backend: 'svg', minimap: false, messages: zhCN },
      attachTo: document.body
    })

    expect(wrapper.find('.flow-palette__header').text()).toBe('节点')
    const beforeCount = wrapper.findAll('.flow-palette-item').length
    store.nodeTypes.define({
      type: 'custom',
      label: 'Custom',
      shape: 'circle',
      width: 60,
      height: 60,
      ports: []
    })
    await nextTick()
    expect(wrapper.findAll('.flow-palette-item')).toHaveLength(beforeCount + 1)

    const surface = wrapper.find('.flow-surface')
    await surface.trigger('pointerdown', {
      pointerId: 1,
      clientX: 180,
      clientY: 120,
      button: 0,
      buttons: 1
    })
    await surface.trigger('pointerup', {
      pointerId: 1,
      clientX: 180,
      clientY: 120,
      button: 0,
      buttons: 0
    })
    expect(wrapper.emitted('selectChange')?.at(-1)?.[0]).toEqual([a.id])
    wrapper.unmount()
  })
})
