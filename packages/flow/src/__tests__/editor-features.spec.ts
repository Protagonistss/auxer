import { describe, expect, it, vi } from 'vitest'

import { buildFrame } from '../frame'
import { FlowClipboard } from '../interaction/clipboard'
import { FlowController, type KeyInfo, type PointerInfo } from '../interaction/controller'
import { computeResizedRect, hitTestResizeHandle } from '../interaction/resize'
import { computeSnap } from '../interaction/snap'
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

describe('Alignment snapping & guides', () => {
  it('snaps a dragged box to a nearby neighbor edge and emits alignment guides', () => {
    const store = new FlowStore()
    const a = store.addNode({ type: 'step', position: { x: 100, y: 100 } })
    const b = store.addNode({ type: 'step', position: { x: 103, y: 300 } })

    const snapped = computeSnap(
      store,
      new Set([b.id]),
      { x: 103, y: 300, width: b.width, height: b.height },
      { zoom: 1, thresholdPx: 6 }
    )
    expect(snapped.dx).toBe(-3)
    expect(snapped.dy).toBe(0)
    expect(snapped.guides).toHaveLength(1)
    expect(snapped.guides[0]).toMatchObject({ axis: 'x', coord: a.position.x })
  })
})

describe('Node resizing', () => {
  it('hits corner handles and enforces minimum dimensions', () => {
    const store = new FlowStore()
    const node = store.addNode({
      type: 'step',
      position: { x: 100, y: 100 },
      width: 160,
      height: 64
    })

    expect(hitTestResizeHandle(node, { x: 260, y: 164 }, 1)).toBe('se')
    expect(hitTestResizeHandle(node, { x: 100, y: 100 }, 1)).toBe('nw')
    expect(hitTestResizeHandle(node, { x: 180, y: 132 }, 1)).toBeNull()

    const shrunk = computeResizedRect({ x: 100, y: 100, width: 160, height: 64 }, 'se', -500, -500)
    expect(shrunk.width).toBe(48)
    expect(shrunk.height).toBe(32)
  })

  it('resizes a selected node via controller drag as one undoable transaction', () => {
    const store = new FlowStore()
    const node = store.addNode({
      type: 'step',
      position: { x: 100, y: 100 },
      width: 160,
      height: 64
    })
    store.setSelection([node.id])
    store.clearHistory()

    const controller = new FlowController({
      store,
      getSize: () => ({ width: 800, height: 600 }),
      requestRender: vi.fn()
    })

    controller.pointerDown(pointer(260, 164))
    expect(controller.mode).toBe('resizing')
    controller.pointerMove(pointer(310, 204))
    controller.pointerUp()

    expect(store.getNode(node.id)?.width).toBe(210)
    expect(store.getNode(node.id)?.height).toBe(104)
    expect(store.canUndo).toBe(true)

    store.undo()
    expect(store.getNode(node.id)?.width).toBe(160)
    expect(store.getNode(node.id)?.height).toBe(64)
  })
})

describe('FlowClipboard & shortcuts', () => {
  it('copies selected subgraph with internal edges and pastes with fresh ids', () => {
    const store = new FlowStore()
    const a = store.addNode({ type: 'step', position: { x: 0, y: 0 }, label: 'A' })
    const b = store.addNode({ type: 'step', position: { x: 0, y: 140 }, label: 'B' })
    const c = store.addNode({ type: 'step', position: { x: 300, y: 140 }, label: 'C' })
    store.connect({ node: a.id, port: 'out' }, { node: b.id, port: 'in' })
    store.connect({ node: a.id, port: 'out' }, { node: c.id, port: 'in' })
    store.setSelection([a.id, b.id])
    store.clearHistory()

    const clipboard = new FlowClipboard()
    const snap = clipboard.copySelection(store)
    expect(snap?.nodes).toHaveLength(2)
    expect(snap?.edges).toHaveLength(1)

    const pasted = clipboard.paste(store)
    expect(pasted).toHaveLength(3)
    expect(store.nodes.size).toBe(5)
    expect(store.edges.size).toBe(3)
    expect(store.canUndo).toBe(true)

    store.undo()
    expect(store.nodes.size).toBe(3)
    expect(store.edges.size).toBe(2)
  })

  it('wires Ctrl+C/V/D and double-click edit requests on FlowController', () => {
    const store = new FlowStore()
    const a = store.addNode({ type: 'step', position: { x: 100, y: 100 }, label: 'Origin' })
    const onEditRequest = vi.fn()
    const controller = new FlowController({
      store,
      getSize: () => ({ width: 800, height: 600 }),
      requestRender: vi.fn(),
      onEditRequest
    })

    store.setSelection([a.id])
    expect(controller.keyDown(key('KeyD', { ctrlKey: true }))).toBe(true)
    expect(store.nodes.size).toBe(2)

    controller.doubleClick(pointer(180, 132))
    expect(onEditRequest).toHaveBeenCalledWith({ kind: 'node', id: a.id })
  })
})

describe('Multi-source hyperedge grouping', () => {
  it('focuses all branches sharing a groupId together', () => {
    const store = new FlowStore()
    const a = store.addNode({ id: 'a', type: 'step', position: { x: 0, y: 0 } })
    const b = store.addNode({ id: 'b', type: 'step', position: { x: 240, y: 0 } })
    const target = store.addNode({ id: 't', type: 'step', position: { x: 120, y: 200 } })
    const e1 = store.addEdge({
      source: { node: a.id, port: 'out' },
      target: { node: target.id, port: 'in' },
      groupId: 'close-all',
      junction: { x: 200, y: 150 },
      label: '关闭'
    })
    const e2 = store.addEdge({
      source: { node: b.id, port: 'out' },
      target: { node: target.id, port: 'in' },
      groupId: 'close-all',
      junction: { x: 200, y: 150 }
    })

    store.setHover({ kind: 'edge', id: e1.id })
    const frame = buildFrame(store, {
      size: { width: 800, height: 600 },
      dpr: 1,
      overlay: { connecting: null, marquee: null }
    })
    expect(frame.focusedEdgeIds.has(e1.id)).toBe(true)
    expect(frame.focusedEdgeIds.has(e2.id)).toBe(true)
    expect(frame.focusedNodeIds.has(b.id)).toBe(true)
  })
})
