import { rectFromPoints } from '../math/rect'
import { screenToWorld, visibleWorldRect } from '../math/viewport'
import type { FlowStore, Hover } from '../store'
import type { EdgeEndpoint, FlowEdge, FlowNode, Point, Rect, Size, Viewport } from '../types'
import { FlowClipboard } from './clipboard'
import { hitTest } from './hitTest'
import {
  computeResizedRect,
  cursorForResizeHandle,
  hitTestResizeHandle,
  type ResizeHandle
} from './resize'
import { computeSnap, type AlignmentGuide } from './snap'

/** A pointer event stripped of everything DOM-specific. `x`/`y` are relative to the canvas. */
export interface PointerInfo {
  x: number
  y: number
  button: number
  buttons: number
  shiftKey: boolean
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  pointerId: number
}

export interface WheelInfo {
  x: number
  y: number
  deltaX: number
  deltaY: number
  deltaMode: 0 | 1 | 2
  ctrlKey: boolean
}

export interface KeyInfo {
  key: string
  code: string
  shiftKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
}

export type EditTarget = { kind: 'node'; id: string } | { kind: 'edge'; id: string }

export interface ControllerHost {
  store: FlowStore
  /** Current size of the canvas in CSS pixels. */
  getSize(): Size
  /** Ask for a repaint because the interaction state changed. */
  requestRender(): void
  /** Invoked on double-click of a node or edge so the UI host can open an inline label editor. */
  onEditRequest?(target: EditTarget): void
  /** Invoked after the user connected two ports by dragging, with the edge that was created. */
  onConnect?(edge: FlowEdge): void
}

export type WheelBehavior = 'zoom' | 'pan' | 'auto'

export interface ControllerOptions {
  /** Drag the background to pan (the default). Shift-drag still rubber-band selects. */
  panOnDrag?: boolean
  /** When `true`, panning, zooming, hover and selection still work, while edits are blocked. */
  readonly?: boolean
  /** Whether the user may pan at all (middle button, hand tool, space-drag, background drag). Default `true`; turn it off when the host owns the viewport, e.g. to keep the diagram fitted. */
  pan?: boolean
  /** How wheel events affect the viewport. `'zoom'` always zooms; `'pan'` pans (Ctrl+wheel zooms); `'auto'` zooms on Ctrl/pinch or coarse mouse wheel and pans on two-finger trackpad scroll. Defaults to `'zoom'`. */
  wheelBehavior?: WheelBehavior
  /** Enable smart alignment snapping & visual guide lines while dragging. Defaults to `true`. */
  snap?: boolean
  /** Optional world-unit grid snap size applied when no neighbor alignment hits. Defaults to `0`. */
  gridSize?: number
  /** Shared clipboard instance. Defaults to a per-controller clipboard. */
  clipboard?: FlowClipboard
}

export type Tool = 'select' | 'hand'
/** Active pointer gesture state of `FlowController`. */
export type GestureState = 'idle' | 'panning' | 'dragging' | 'resizing' | 'marquee' | 'connecting'
export type Cursor =
  | 'default'
  | 'move'
  | 'grab'
  | 'grabbing'
  | 'crosshair'
  | 'nwse-resize'
  | 'nesw-resize'
  | 'ns-resize'
  | 'ew-resize'

/** Things drawn while a gesture is in progress. `marquee` is screen space; `guides` are world space. */
export interface Overlay {
  connecting: { from: Point; to: Point } | null
  marquee: Rect | null
  guides?: readonly AlignmentGuide[]
}

export interface DragState {
  start: Point
  origins: Map<string, Point>
  originBounds: Rect
  ids: ReadonlySet<string>
  moved: boolean
}

interface ResizeState {
  nodeId: string
  handle: ResizeHandle
  start: Point
  origin: Rect
  ids: ReadonlySet<string>
  moved: boolean
}

const ZOOM_PER_PIXEL = 0.0015
const RESIZE_MIN_ZOOM = 0.45
const MAX_SNAP_SELECTION = 32
const EMPTY_DRAG_IDS: ReadonlySet<string> = new Set()
const EMPTY_GUIDES: readonly AlignmentGuide[] = []

const ARROWS: Readonly<Record<string, Point>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 }
}

const centerOf = (node: FlowNode): Point => ({
  x: node.position.x + node.width / 2,
  y: node.position.y + node.height / 2
})

/** The selectable node closest to `from` in `direction`: straight ahead wins over far to the side. */
const nearestNode = (store: FlowStore, from: FlowNode, direction: Point): FlowNode | null => {
  const origin = centerOf(from)
  let best: FlowNode | null = null
  let bestScore = Infinity
  for (const node of store.nodes.values()) {
    if (node.id === from.id || node.selectable === false) continue
    const center = centerOf(node)
    const along = (center.x - origin.x) * direction.x + (center.y - origin.y) * direction.y
    if (along <= 0) continue
    const aside =
      Math.abs((center.x - origin.x) * direction.y) + Math.abs((center.y - origin.y) * direction.x)
    const score = along + aside * 3
    if (score < bestScore) {
      bestScore = score
      best = node
    }
  }
  return best
}

/** Where keyboard navigation starts without a selection: the top-left-most node, like reading order. */
const leadingNode = (store: FlowStore): FlowNode | null => {
  let best: FlowNode | null = null
  let bestScore = Infinity
  for (const node of store.nodes.values()) {
    if (node.selectable === false) continue
    const center = centerOf(node)
    const score = center.x + center.y
    if (score < bestScore) {
      bestScore = score
      best = node
    }
  }
  return best
}

/**
 * Turns pointer, wheel and keyboard input into store mutations. It holds no DOM references and
 * no state of its own beyond the gesture in progress.
 */
export class FlowController {
  readonly store: FlowStore
  readonly clipboard: FlowClipboard
  mode: GestureState = 'idle'
  tool: Tool = 'select'
  cursor: Cursor = 'default'
  readonly: boolean
  pan: boolean
  wheelBehavior: WheelBehavior
  snap: boolean
  gridSize: number

  readonly #host: ControllerHost
  readonly #panOnDrag: boolean
  readonly #listeners = new Set<() => void>()
  readonly #dragPositions: [string, Point][] = []
  #spaceHeld = false
  #pointer: Point | null = null
  #hoverResize: ResizeHandle | null = null
  #pan: { start: Point; viewport: Viewport } | null = null
  #drag: DragState | null = null
  #resize: ResizeState | null = null
  #guides: readonly AlignmentGuide[] = EMPTY_GUIDES
  #marquee: { start: Point; base: Set<string> } | null = null
  #marqueeRect: Rect | null = null
  #connecting: { from: EdgeEndpoint; to: Point } | null = null

  constructor(
    host: ControllerHost,
    {
      panOnDrag = true,
      readonly = false,
      pan = true,
      wheelBehavior = 'zoom',
      snap = true,
      gridSize = 0,
      clipboard
    }: ControllerOptions = {}
  ) {
    this.#host = host
    this.store = host.store
    this.clipboard = clipboard ?? new FlowClipboard()
    this.#panOnDrag = panOnDrag
    this.readonly = readonly
    this.pan = pan
    this.wheelBehavior = wheelBehavior
    this.snap = snap
    this.gridSize = gridSize
  }

  /* ------------------------------------------------------------------------------------------------
   * State for the UI
   * --------------------------------------------------------------------------------------------- */

  get overlay(): Overlay {
    return {
      connecting: this.#connecting
        ? {
            from: this.store.portPoint(this.#connecting.from) ?? this.#connecting.to,
            to: this.#connecting.to
          }
        : null,
      marquee: this.#marqueeRect,
      guides: this.#guides
    }
  }

  /** Node ids currently being dragged or resized, used by layered renderers to split static/dynamic layers. */
  get draggingIds(): ReadonlySet<string> {
    if (this.#drag) return this.#drag.ids
    if (this.#resize) return this.#resize.ids
    return EMPTY_DRAG_IDS
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  setTool(tool: Tool): void {
    this.tool = tool
    this.#refreshCursor()
    this.#changed()
  }

  setReadonly(readonly: boolean): void {
    if (this.readonly === readonly) return
    if (
      readonly &&
      (this.mode === 'dragging' || this.mode === 'resizing' || this.mode === 'connecting')
    ) {
      this.cancelGesture()
    }
    this.readonly = readonly
    this.#hoverResize = null
    this.#refreshCursor()
    this.#changed()
  }

  setPan(pan: boolean): void {
    if (this.pan === pan) return
    if (!pan && this.mode === 'panning') this.cancelGesture()
    this.pan = pan
    this.#refreshCursor()
    this.#changed()
  }

  /** Arrow keys walk the selection to the nearest node in that direction, the keyboard's roving focus. */
  #moveSelection(direction: Point): boolean {
    const store = this.store
    // A multi-selection has no single place to start from, so it is left alone.
    if (store.selection.size > 1) return false
    const [only] = store.selection
    const anchor = store.selection.size === 1 ? store.getNode(only) : undefined
    const next = anchor ? nearestNode(store, anchor, direction) : leadingNode(store)
    if (!next) return false
    store.setSelection([next.id])
    this.#ensureVisible(next)
    return true
  }

  /** Enter asks the host to edit the single selected node or edge, exactly like a double-click. */
  #requestEdit(): boolean {
    if (this.readonly || !this.#host.onEditRequest || this.store.selection.size !== 1) return false
    const [id] = this.store.selection
    const target: EditTarget | null = this.store.getNode(id)
      ? { kind: 'node', id }
      : this.store.getEdge(id)
        ? { kind: 'edge', id }
        : null
    if (!target) return false
    this.#host.onEditRequest(target)
    return true
  }

  /** Pans just enough to bring a node into view, so keyboard selection never lands off-screen. */
  #ensureVisible(node: FlowNode): void {
    const size = this.#host.getSize()
    const viewport = this.store.viewport
    if (size.width === 0 || size.height === 0) return
    const view = visibleWorldRect(viewport, size)
    const margin = 24 / viewport.zoom
    const { x, y } = node.position
    const { width, height } = node
    let dx = 0
    let dy = 0
    if (x < view.x + margin) dx = view.x + margin - x
    else if (x + width > view.x + view.width - margin) dx = view.x + view.width - margin - width - x
    if (y < view.y + margin) dy = view.y + margin - y
    else if (y + height > view.y + view.height - margin)
      dy = view.y + view.height - margin - height - y
    if (dx === 0 && dy === 0) return
    this.store.setViewport({
      ...viewport,
      x: viewport.x + dx * viewport.zoom,
      y: viewport.y + dy * viewport.zoom
    })
  }

  setSnap(snap: boolean): void {
    this.snap = snap
  }

  /* ------------------------------------------------------------------------------------------------
   * Pointer
   * --------------------------------------------------------------------------------------------- */

  pointerDown(event: PointerInfo): void {
    const pointer = { x: event.x, y: event.y }
    this.#pointer = pointer

    if (event.button === 1 || this.tool === 'hand' || this.#spaceHeld) {
      this.#startPan(pointer)
      return
    }
    if (event.button !== 0) return

    const world = screenToWorld(this.store.viewport, pointer)

    // Check resize handles on a single selected node first so corner handles win over ports/body.
    if (!this.readonly) {
      const resizable = this.#singleResizableNode()
      if (resizable) {
        const handle = hitTestResizeHandle(resizable, world, this.store.viewport.zoom)
        if (handle) {
          this.#startResize(resizable, handle, world)
          return
        }
      }
    }

    const hit = hitTest(this.store, world, this.store.viewport.zoom)

    if (hit?.kind === 'port') {
      if (this.readonly) return
      this.#connecting = { from: { node: hit.node, port: hit.port }, to: world }
      this.#setMode('connecting')
      return
    }

    if (hit?.kind === 'node' || hit?.kind === 'edge') {
      const id = hit.id
      const selectable = hit.kind === 'edge' || this.store.getNode(id)?.selectable !== false
      if (selectable) {
        if (event.shiftKey) this.store.toggleInSelection(id)
        else if (!this.store.selection.has(id)) this.store.setSelection([id])
      }

      if (!this.readonly && hit.kind === 'node' && this.store.selection.has(id)) {
        this.#startDrag(world)
      }
      return
    }

    if (event.shiftKey || !this.#panOnDrag || !this.pan) this.#startMarquee(pointer, event.shiftKey)
    else this.#startPan(pointer)
  }

  pointerMove(event: PointerInfo): void {
    const pointer = { x: event.x, y: event.y }
    this.#pointer = pointer

    switch (this.mode) {
      case 'panning':
        if (this.#pan) {
          this.store.setViewport({
            ...this.#pan.viewport,
            x: this.#pan.viewport.x + pointer.x - this.#pan.start.x,
            y: this.#pan.viewport.y + pointer.y - this.#pan.start.y
          })
        }
        return
      case 'dragging':
        if (this.#drag) {
          const world = screenToWorld(this.store.viewport, pointer)
          let dx = world.x - this.#drag.start.x
          let dy = world.y - this.#drag.start.y
          if (dx !== 0 || dy !== 0 || this.#drag.moved) {
            this.#drag.moved = true

            // Alt temporarily disables alignment snapping (standard design-tool convention).
            if (this.snap && !event.altKey && this.#drag.ids.size <= MAX_SNAP_SELECTION) {
              const candidateBox: Rect = {
                x: this.#drag.originBounds.x + dx,
                y: this.#drag.originBounds.y + dy,
                width: this.#drag.originBounds.width,
                height: this.#drag.originBounds.height
              }
              const snapped = computeSnap(this.store, this.#drag.ids, candidateBox, {
                zoom: this.store.viewport.zoom,
                gridSize: this.gridSize
              })
              dx += snapped.dx
              dy += snapped.dy
              this.#guides = snapped.guides
            } else {
              this.#guides = EMPTY_GUIDES
            }

            this.#dragPositions.length = 0
            for (const [id, origin] of this.#drag.origins) {
              this.#dragPositions.push([id, { x: origin.x + dx, y: origin.y + dy }])
            }
            this.store.setNodePositions(this.#dragPositions)
          }
        }
        return
      case 'resizing':
        if (this.#resize) {
          const world = screenToWorld(this.store.viewport, pointer)
          const dx = world.x - this.#resize.start.x
          const dy = world.y - this.#resize.start.y
          if (dx !== 0 || dy !== 0 || this.#resize.moved) {
            this.#resize.moved = true
            const next = computeResizedRect(this.#resize.origin, this.#resize.handle, dx, dy)
            this.store.updateNode(this.#resize.nodeId, {
              position: { x: next.x, y: next.y },
              width: next.width,
              height: next.height
            })
          }
        }
        return
      case 'marquee':
        this.#updateMarquee(pointer)
        return
      case 'connecting':
        if (this.#connecting) this.#connecting.to = screenToWorld(this.store.viewport, pointer)
        this.#changed()
        return
      case 'idle':
        this.#updateHover(pointer)
        return
    }
  }

  pointerUp(): void {
    switch (this.mode) {
      case 'dragging':
        // One gesture, one history entry: commit as a whole, or drop it if nothing moved.
        if (this.#drag?.moved) this.store.commit()
        else this.store.cancel()
        this.#drag = null
        this.#dragPositions.length = 0
        this.#guides = EMPTY_GUIDES
        break
      case 'resizing':
        if (this.#resize?.moved) this.store.commit()
        else this.store.cancel()
        this.#resize = null
        break
      case 'connecting': {
        const connecting = this.#connecting
        this.#connecting = null
        if (connecting && this.#pointer) {
          const world = screenToWorld(this.store.viewport, this.#pointer)
          const hit = hitTest(this.store, world, this.store.viewport.zoom)
          if (hit?.kind === 'port') {
            const edge = this.store.connect(connecting.from, { node: hit.node, port: hit.port })
            if (edge) this.#host.onConnect?.(edge)
          }
        }
        break
      }
      case 'panning':
        this.#pan = null
        break
      case 'marquee':
        this.#marquee = null
        this.#marqueeRect = null
        break
      case 'idle':
        return
    }
    this.#setMode('idle')
  }

  /** Trigger an inline edit request on the node or edge under the double-click point. */
  doubleClick(event: PointerInfo): void {
    if (this.readonly || !this.#host.onEditRequest) return
    const world = screenToWorld(this.store.viewport, { x: event.x, y: event.y })
    const hit = hitTest(this.store, world, this.store.viewport.zoom)
    if (hit?.kind === 'node') this.#host.onEditRequest({ kind: 'node', id: hit.id })
    else if (hit?.kind === 'edge') this.#host.onEditRequest({ kind: 'edge', id: hit.id })
  }

  /** The gesture was interrupted (pointercancel, the window lost focus, Escape). */
  cancelGesture(): void {
    if (this.mode === 'dragging') {
      this.store.cancel()
      this.#drag = null
      this.#dragPositions.length = 0
      this.#guides = EMPTY_GUIDES
    } else if (this.mode === 'resizing') {
      this.store.cancel()
      this.#resize = null
    }
    this.#pan = null
    this.#connecting = null
    this.#marquee = null
    this.#marqueeRect = null
    this.#setMode('idle')
  }

  /* ------------------------------------------------------------------------------------------------
   * Wheel
   * --------------------------------------------------------------------------------------------- */

  wheel(event: WheelInfo): void {
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1
    const dx = event.deltaX * unit
    const dy = event.deltaY * unit

    const isTrackpadPan =
      this.wheelBehavior === 'pan'
        ? !event.ctrlKey
        : this.wheelBehavior === 'auto'
          ? !event.ctrlKey &&
            event.deltaMode === 0 &&
            (dx !== 0 || Math.abs(dy) < 50 || !Number.isInteger(dy))
          : false

    if (isTrackpadPan) {
      if (this.pan) this.store.panBy(-dx, -dy)
      return
    }

    const factor = Math.exp(-dy * ZOOM_PER_PIXEL)
    this.store.zoomAt({ x: event.x, y: event.y }, factor)
  }

  /* ------------------------------------------------------------------------------------------------
   * Keyboard
   * --------------------------------------------------------------------------------------------- */

  /** Returns whether the key was consumed, so the caller can call `preventDefault()`. */
  keyDown(event: KeyInfo): boolean {
    const primary = event.ctrlKey || event.metaKey

    if (event.code === 'Space') {
      this.#spaceHeld = true
      this.#refreshCursor()
      this.#changed()
      return true
    }
    if (event.key === 'Escape') {
      if (this.mode === 'idle') this.store.clearSelection()
      else this.cancelGesture()
      return true
    }
    const arrow = ARROWS[event.key]
    if (!primary && arrow) return this.#moveSelection(arrow)
    if (!primary && (event.key === 'Enter' || event.code === 'NumpadEnter')) {
      return this.#requestEdit()
    }
    if (primary && event.code === 'KeyA') {
      this.store.selectAll()
      return true
    }
    if (primary && event.code === 'KeyC') {
      this.copySelection()
      return true
    }
    if (this.readonly) return false

    if (primary && event.code === 'KeyV') {
      this.paste()
      return true
    }
    if (primary && event.code === 'KeyD') {
      this.duplicateSelection()
      return true
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      this.store.deleteSelection()
      return true
    }
    if (primary && event.code === 'KeyZ') {
      if (event.shiftKey) this.store.redo()
      else this.store.undo()
      return true
    }
    if (primary && event.code === 'KeyY') {
      this.store.redo()
      return true
    }
    return false
  }

  keyUp(event: KeyInfo): boolean {
    if (event.code !== 'Space') return false
    this.#spaceHeld = false
    this.#refreshCursor()
    this.#changed()
    return true
  }

  /* ------------------------------------------------------------------------------------------------
   * Commands for toolbars and menus
   * --------------------------------------------------------------------------------------------- */

  zoomBy(factor: number): void {
    const size = this.#host.getSize()
    this.store.zoomAt({ x: size.width / 2, y: size.height / 2 }, factor)
  }

  /** Show all content; `maxZoom` caps how far small content is blown up. */
  fitView(maxZoom?: number): void {
    this.store.fitView(this.#host.getSize(), 64, maxZoom)
  }

  copySelection(): boolean {
    return this.clipboard.copySelection(this.store) !== null
  }

  paste(): string[] {
    if (this.readonly) return []
    return this.clipboard.paste(this.store)
  }

  duplicateSelection(): string[] {
    if (this.readonly) return []
    return this.clipboard.duplicateSelection(this.store)
  }

  /** Add a node of the given type in the middle of the view and select it. Returns its id, or `null` when readonly. */
  addNodeAtCenter(type: string): string | null {
    if (this.readonly) return null
    const size = this.#host.getSize()
    const world = screenToWorld(this.store.viewport, { x: size.width / 2, y: size.height / 2 })
    const node = this.store.addNodeAt(type, world)
    this.store.setSelection([node.id])
    return node.id
  }

  /* ------------------------------------------------------------------------------------------------
   * Gestures
   * --------------------------------------------------------------------------------------------- */

  #singleResizableNode(): FlowNode | null {
    if (this.store.selection.size !== 1 || this.store.viewport.zoom < RESIZE_MIN_ZOOM) return null
    for (const id of this.store.selection) {
      const node = this.store.getNode(id)
      if (node && node.resizable !== false) return node
    }
    return null
  }

  #startPan(pointer: Point): void {
    if (!this.pan) return
    this.#pan = { start: pointer, viewport: { ...this.store.viewport } }
    this.#setMode('panning')
  }

  #startDrag(world: Point): void {
    const origins = new Map<string, Point>()
    const ids = new Set<string>()
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity

    for (const id of this.store.selection) {
      const node = this.store.getNode(id)
      if (node && node.draggable !== false) {
        origins.set(id, { ...node.position })
        ids.add(id)
        if (node.position.x < minX) minX = node.position.x
        if (node.position.y < minY) minY = node.position.y
        if (node.position.x + node.width > maxX) maxX = node.position.x + node.width
        if (node.position.y + node.height > maxY) maxY = node.position.y + node.height
      }
    }
    if (origins.size === 0) return

    this.store.begin()
    this.#drag = {
      start: world,
      origins,
      originBounds: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
      ids,
      moved: false
    }
    this.#setMode('dragging')
  }

  #startResize(node: FlowNode, handle: ResizeHandle, world: Point): void {
    this.store.begin()
    this.#resize = {
      nodeId: node.id,
      handle,
      start: world,
      origin: { x: node.position.x, y: node.position.y, width: node.width, height: node.height },
      ids: new Set([node.id]),
      moved: false
    }
    this.#setMode('resizing')
  }

  #startMarquee(pointer: Point, additive: boolean): void {
    this.#marquee = { start: pointer, base: additive ? new Set(this.store.selection) : new Set() }
    this.#marqueeRect = rectFromPoints(pointer, pointer)
    if (!additive) this.store.clearSelection()
    this.#setMode('marquee')
  }

  #updateMarquee(pointer: Point): void {
    if (!this.#marquee) return
    const rect = rectFromPoints(this.#marquee.start, pointer)
    this.#marqueeRect = rect

    const { zoom } = this.store.viewport
    const world = {
      x: (rect.x - this.store.viewport.x) / zoom,
      y: (rect.y - this.store.viewport.y) / zoom,
      width: rect.width / zoom,
      height: rect.height / zoom
    }
    const ids = new Set(this.#marquee.base)
    for (const node of this.store.queryNodes(world)) {
      if (node.selectable !== false) ids.add(node.id)
    }
    this.store.setSelection(ids)
    this.#changed()
  }

  #updateHover(pointer: Point): void {
    const world = screenToWorld(this.store.viewport, pointer)
    const previousResize = this.#hoverResize
    const resizable = !this.readonly ? this.#singleResizableNode() : null
    this.#hoverResize = resizable
      ? hitTestResizeHandle(resizable, world, this.store.viewport.zoom)
      : null

    const previousHover = this.store.hover
    if (this.#hoverResize) {
      this.store.setHover(null)
    } else {
      this.store.setHover(hitTest(this.store, world, this.store.viewport.zoom))
    }

    const previousCursor = this.cursor
    this.#refreshCursor()
    if (
      this.store.hover !== previousHover ||
      this.#hoverResize !== previousResize ||
      this.cursor !== previousCursor
    ) {
      this.#changed()
    }
  }

  #setMode(mode: GestureState): void {
    if (this.mode === mode) return
    this.mode = mode
    this.#refreshCursor()
    this.#changed()
  }

  #refreshCursor(): void {
    if (this.mode === 'resizing' && this.#resize) {
      this.cursor = cursorForResizeHandle(this.#resize.handle)
      return
    }
    if (this.mode === 'idle' && this.#hoverResize) {
      this.cursor = cursorForResizeHandle(this.#hoverResize)
      return
    }
    const hover: Hover = this.store.hover
    this.cursor =
      this.mode === 'panning' || this.#spaceHeld
        ? this.mode === 'panning'
          ? 'grabbing'
          : 'grab'
        : this.mode === 'dragging'
          ? 'move'
          : this.mode === 'connecting' || this.mode === 'marquee'
            ? 'crosshair'
            : this.tool === 'hand'
              ? 'grab'
              : !this.readonly && hover?.kind === 'port'
                ? 'crosshair'
                : !this.readonly && hover?.kind === 'node'
                  ? 'move'
                  : 'default'
  }

  #changed(): void {
    for (const listener of this.#listeners) listener()
    this.#host.requestRender()
  }
}
