import { describe, expect, it, vi } from 'vitest'

import { FlowController, type KeyInfo, type PointerInfo } from '../interaction/controller'
import { screenToWorld, worldToScreen } from '../math/viewport'
import { FlowStore } from '../store'

const pointer = (x: number, y: number, overrides: Partial<PointerInfo> = {}): PointerInfo => ({
  x,
  y,
  button: 0,
  buttons: 1,
  shiftKey: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  pointerId: 1,
  ...overrides
})

const key = (code: string, overrides: Partial<KeyInfo> = {}): KeyInfo => ({
  key: code,
  code,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...overrides
})

function setup() {
  const store = new FlowStore()
  // Node A covers (100,100)-(260,164) with its "out" port at (180,164); B covers (400,300)-(560,364), "in" at (480,300).
  const a = store.addNodeAt('step', { x: 180, y: 132 })
  const b = store.addNodeAt('step', { x: 480, y: 332 })
  const host = { store, getSize: () => ({ width: 800, height: 600 }), requestRender: vi.fn() }
  const controller = new FlowController(host)
  store.clearHistory()
  return { store, controller, a, b, host }
}

describe('FlowController', () => {
  it('selects a node on click without touching the history', () => {
    const { store, controller, a } = setup()

    controller.pointerDown(pointer(180, 132))
    controller.pointerUp()

    expect([...store.selection]).toEqual([a.id])
    expect(controller.mode).toBe('idle')
    expect(store.canUndo).toBe(false)
  })

  it('drags the selection and records the gesture as one undoable step', () => {
    const { store, controller, a } = setup()

    controller.pointerDown(pointer(180, 132))
    expect(controller.mode).toBe('dragging')
    controller.pointerMove(pointer(230, 132))
    controller.pointerMove(pointer(280, 182))
    expect(store.getNode(a.id)?.position).toEqual({ x: 200, y: 150 })
    controller.pointerUp()

    expect(controller.mode).toBe('idle')
    expect(store.getNode(a.id)?.position).toEqual({ x: 200, y: 150 })
    store.undo()
    expect(store.getNode(a.id)?.position).toEqual({ x: 100, y: 100 })
  })

  it('does not create history for a click that did not move', () => {
    const { store, controller } = setup()

    controller.pointerDown(pointer(180, 132))
    controller.pointerUp()
    expect(store.canUndo).toBe(false)
  })

  it('reverts a drag that is interrupted', () => {
    const { store, controller, a } = setup()

    controller.pointerDown(pointer(180, 132))
    controller.pointerMove(pointer(400, 400))
    controller.cancelGesture()
    expect(store.getNode(a.id)?.position).toEqual({ x: 100, y: 100 })
    expect(store.canUndo).toBe(false)
    expect(controller.mode).toBe('idle')
  })

  it('toggles the selection with shift and drags everything selected', () => {
    const { store, controller, a, b } = setup()

    controller.pointerDown(pointer(180, 132))
    controller.pointerUp()
    controller.pointerDown(pointer(480, 332, { shiftKey: true }))
    controller.pointerUp()
    expect([...store.selection].toSorted()).toEqual([a.id, b.id].toSorted())

    controller.pointerDown(pointer(480, 332))
    controller.pointerMove(pointer(500, 332))
    controller.pointerUp()
    expect(store.getNode(a.id)?.position.x).toBe(120)
    expect(store.getNode(b.id)?.position.x).toBe(420)
  })

  it('pans when the background is dragged', () => {
    const { store, controller } = setup()

    controller.pointerDown(pointer(50, 50))
    expect(controller.mode).toBe('panning')
    controller.pointerMove(pointer(90, 110))
    controller.pointerUp()

    expect(store.viewport).toEqual({ x: 40, y: 60, zoom: 1 })
    expect(store.canUndo).toBe(false)
  })

  it('rubber-band selects with shift-drag on the background', () => {
    const { store, controller, a, b } = setup()

    controller.pointerDown(pointer(90, 90, { shiftKey: true }))
    expect(controller.mode).toBe('marquee')
    controller.pointerMove(pointer(500, 350))
    expect(controller.overlay.marquee).toEqual({ x: 90, y: 90, width: 410, height: 260 })
    controller.pointerUp()

    expect([...store.selection].toSorted()).toEqual([a.id, b.id].toSorted())
    expect(controller.overlay.marquee).toBeNull()
  })

  it('connects two ports by dragging from one to the other', () => {
    const { store, controller, a, b } = setup()

    controller.pointerDown(pointer(180, 164))
    expect(controller.mode).toBe('connecting')
    controller.pointerMove(pointer(300, 220))
    expect(controller.overlay.connecting?.from).toEqual({ x: 180, y: 164 })
    controller.pointerMove(pointer(480, 300))
    controller.pointerUp()

    const edge = [...store.edges.values()][0]
    expect(edge).toMatchObject({
      source: { node: a.id, port: 'out' },
      target: { node: b.id, port: 'in' }
    })
    expect(controller.mode).toBe('idle')
    expect(controller.overlay.connecting).toBeNull()
    store.undo()
    expect(store.edges.size).toBe(0)
  })

  it('creates no edge when a connection ends in empty space', () => {
    const { store, controller } = setup()

    controller.pointerDown(pointer(180, 164))
    controller.pointerMove(pointer(700, 500))
    controller.pointerUp()

    expect(store.edges.size).toBe(0)
    expect(store.canUndo).toBe(false)
  })

  it('zooms around the pointer on wheel, also for line and page deltas', () => {
    for (const deltaMode of [0, 1, 2] as const) {
      const { store, controller } = setup()
      const anchor = { x: 400, y: 300 }
      const before = screenToWorld(store.viewport, anchor)

      controller.wheel({
        x: anchor.x,
        y: anchor.y,
        deltaX: 0,
        deltaY: -100,
        deltaMode,
        ctrlKey: deltaMode === 0
      })
      const after = screenToWorld(store.viewport, anchor)

      expect(store.viewport.zoom).toBeGreaterThan(1)
      expect(after.x).toBeCloseTo(before.x, 9)
      expect(after.y).toBeCloseTo(before.y, 9)
    }
  })

  it('handles the keyboard', () => {
    const { store, controller, a, b } = setup()

    controller.pointerDown(pointer(180, 132))
    controller.pointerUp()
    expect(controller.keyDown(key('Delete', { key: 'Delete' }))).toBe(true)
    expect(store.nodes.size).toBe(1)
    expect(store.getNode(a.id)).toBeUndefined()

    expect(controller.keyDown(key('KeyZ', { key: 'z', ctrlKey: true }))).toBe(true)
    expect(store.getNode(a.id)).toBeDefined()

    expect(controller.keyDown(key('KeyA', { key: 'a', ctrlKey: true }))).toBe(true)
    expect(store.selection.size).toBe(2)
    controller.keyDown(key('Escape', { key: 'Escape' }))
    expect(store.selection.size).toBe(0)

    store.removeNode(b.id)
    expect(controller.keyDown(key('KeyZ', { key: 'z', ctrlKey: true, shiftKey: true }))).toBe(true)
    expect(store.getNode(b.id)).toBeUndefined()
    expect(controller.keyDown(key('KeyY', { key: 'y', ctrlKey: true }))).toBe(true)
    expect(store.getNode(b.id)).toBeUndefined()
    expect(store.canRedo).toBe(false)
    expect(controller.keyDown(key('KeyQ'))).toBe(false)
  })

  it('pans instead of selecting while the space bar is held', () => {
    const { store, controller } = setup()

    expect(controller.keyDown(key('Space', { key: ' ' }))).toBe(true)
    expect(controller.cursor).toBe('grab')
    controller.pointerDown(pointer(180, 132))
    expect(controller.mode).toBe('panning')
    controller.pointerMove(pointer(200, 132))
    controller.pointerUp()
    expect(store.viewport.x).toBe(20)
    expect(store.selection.size).toBe(0)
    controller.keyUp(key('Space', { key: ' ' }))
    expect(controller.cursor).toBe('default')
  })

  it('does not pan while panning is disabled, whatever the gesture', () => {
    const store = new FlowStore()
    store.addNodeAt('step', { x: 180, y: 132 })
    const controller = new FlowController(
      { store, getSize: () => ({ width: 800, height: 600 }), requestRender: vi.fn() },
      { pan: false }
    )
    const before = { ...store.viewport }

    // A background drag selects instead; the hand tool and the middle button do nothing at all.
    controller.pointerDown(pointer(700, 500))
    expect(controller.mode).toBe('marquee')
    controller.pointerUp()
    for (const gesture of [
      { button: 0, buttons: 1, tool: 'hand' as const },
      { button: 1, buttons: 4, tool: 'select' as const }
    ]) {
      controller.setTool(gesture.tool)
      controller.pointerDown(
        pointer(700, 500, { button: gesture.button, buttons: gesture.buttons })
      )
      controller.pointerMove(
        pointer(650, 450, { button: gesture.button, buttons: gesture.buttons })
      )
      controller.pointerUp()
    }
    expect(store.viewport).toEqual(before)

    controller.setPan(true)
    controller.setTool('hand')
    controller.pointerDown(pointer(700, 500))
    controller.pointerMove(pointer(650, 450))
    controller.pointerUp()
    expect(store.viewport).not.toEqual(before)
  })

  it('reports a finished connection to the host', () => {
    const store = new FlowStore()
    store.addNodeAt('step', { x: 180, y: 132 })
    store.addNodeAt('step', { x: 480, y: 332 })
    const onConnect = vi.fn()
    const controller = new FlowController({
      store,
      getSize: () => ({ width: 800, height: 600 }),
      requestRender: vi.fn(),
      onConnect
    })

    controller.pointerDown(pointer(180, 164))
    controller.pointerMove(pointer(480, 300))
    controller.pointerUp()

    expect(onConnect).toHaveBeenCalledExactlyOnceWith([...store.edges.values()][0])
  })

  it('walks the selection with the arrow keys and brings the node into view', () => {
    const { store, controller, a, b } = setup()
    // Directly below A, while B is below and to the right.
    const c = store.addNodeAt('step', { x: 180, y: 332 })

    // Without a selection, navigation starts at the top-left-most node.
    expect(controller.keyDown(key('ArrowDown'))).toBe(true)
    expect([...store.selection]).toEqual([a.id])
    // Straight down wins over down-and-to-the-right.
    controller.keyDown(key('ArrowDown'))
    expect([...store.selection]).toEqual([c.id])
    controller.keyDown(key('ArrowRight'))
    expect([...store.selection]).toEqual([b.id])
    controller.keyDown(key('ArrowLeft'))
    expect([...store.selection]).toEqual([c.id])
    controller.keyDown(key('ArrowUp'))
    expect([...store.selection]).toEqual([a.id])
    // Nothing above A: the key is left to the browser and the selection stays.
    expect(controller.keyDown(key('ArrowUp'))).toBe(false)
    expect([...store.selection]).toEqual([a.id])
    // A multi-selection has no single place to start from and is left alone.
    store.setSelection([a.id, c.id])
    expect(controller.keyDown(key('ArrowRight'))).toBe(false)
    expect(store.selection.size).toBe(2)

    // Landing on something off-screen pans just enough to show it.
    store.setViewport({ x: -2000, y: 0, zoom: 1 })
    store.setSelection([a.id])
    controller.keyDown(key('ArrowRight'))
    expect([...store.selection]).toEqual([b.id])
    expect(worldToScreen(store.viewport, b.position).x).toBeCloseTo(24)
  })

  it('Enter asks the host to edit the single selected item, but never while readonly', () => {
    const store = new FlowStore()
    const a = store.addNodeAt('step', { x: 180, y: 132 })
    const b = store.addNodeAt('step', { x: 480, y: 332 })
    const edge = store.connect({ node: a.id, port: 'out' }, { node: b.id, port: 'in' })
    if (!edge) throw new Error('edge was not created')
    const onEditRequest = vi.fn()
    const controller = new FlowController({
      store,
      getSize: () => ({ width: 800, height: 600 }),
      requestRender: vi.fn(),
      onEditRequest
    })

    expect(controller.keyDown(key('Enter'))).toBe(false)
    store.setSelection([a.id])
    expect(controller.keyDown(key('Enter'))).toBe(true)
    store.setSelection([edge.id])
    expect(controller.keyDown(key('Enter'))).toBe(true)
    expect(onEditRequest.mock.calls).toEqual([
      [{ kind: 'node', id: a.id }],
      [{ kind: 'edge', id: edge.id }]
    ])

    controller.setReadonly(true)
    expect(controller.keyDown(key('Enter'))).toBe(false)
  })

  it('zooms and fits on request', () => {
    const { store, controller } = setup()

    controller.zoomBy(2)
    expect(store.viewport.zoom).toBe(2)
    controller.fitView()
    const bounds = store.contentBounds()
    expect(bounds).not.toBeNull()
    // Both nodes end up inside the 800x600 canvas.
    for (const node of store.nodes.values()) {
      const screenX = node.position.x * store.viewport.zoom + store.viewport.x
      expect(screenX).toBeGreaterThanOrEqual(0)
      expect(screenX + node.width * store.viewport.zoom).toBeLessThanOrEqual(800)
    }
  })

  it('tracks what is under the pointer while idle and mirrors it in the cursor', () => {
    const { store, controller, a } = setup()

    controller.pointerMove(pointer(180, 164))
    expect(store.hover).toEqual({ kind: 'port', node: a.id, port: 'out' })
    expect(controller.cursor).toBe('crosshair')

    controller.pointerMove(pointer(180, 132))
    expect(store.hover).toEqual({ kind: 'node', id: a.id })
    expect(controller.cursor).toBe('move')

    controller.pointerMove(pointer(700, 500))
    expect(store.hover).toBeNull()
    expect(controller.cursor).toBe('default')
  })

  it('tells the host to repaint when the interaction state changes', () => {
    const { controller, host } = setup()

    controller.pointerDown(pointer(50, 50))
    controller.pointerUp()

    expect(host.requestRender).toHaveBeenCalled()
  })

  it('exposes draggingIds during a drag and respects readonly mode', () => {
    const { store, controller, a } = setup()

    controller.pointerDown(pointer(180, 132))
    expect([...controller.draggingIds]).toEqual([a.id])
    controller.pointerUp()
    expect(controller.draggingIds.size).toBe(0)

    controller.setReadonly(true)
    controller.pointerDown(pointer(180, 132))
    expect(controller.mode).toBe('idle')
    expect([...store.selection]).toEqual([a.id])
    expect(controller.keyDown(key('Delete'))).toBe(false)
    expect(controller.addNodeAtCenter('step')).toBeNull()
    expect(store.nodes.size).toBe(2)
  })

  it('supports trackpad pan vs pinch-zoom under auto/pan wheelBehavior', () => {
    const store = new FlowStore()
    const controller = new FlowController(
      { store, getSize: () => ({ width: 800, height: 600 }), requestRender: vi.fn() },
      { wheelBehavior: 'pan' }
    )

    controller.wheel({ x: 400, y: 300, deltaX: 20, deltaY: 30, deltaMode: 0, ctrlKey: false })
    expect(store.viewport).toEqual({ x: -20, y: -30, zoom: 1 })

    controller.wheel({ x: 400, y: 300, deltaX: 0, deltaY: -100, deltaMode: 0, ctrlKey: true })
    expect(store.viewport.zoom).toBeGreaterThan(1)
  })
})
