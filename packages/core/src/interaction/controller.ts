import { rectFromPoints } from '../math/rect'
import { screenToWorld } from '../math/viewport'
import type { FlowStore, Hover } from '../store'
import type { EdgeEndpoint, Point, Rect, Size, Viewport } from '../types'
import { hitTest } from './hitTest'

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

export interface ControllerHost {
  store: FlowStore
  /** Current size of the canvas in CSS pixels. */
  getSize(): Size
  /** Ask for a repaint because the interaction state changed. */
  requestRender(): void
}

export interface ControllerOptions {
  /** Drag the background to pan (the default). Shift-drag still rubber-band selects. */
  panOnDrag?: boolean
}

export type Tool = 'select' | 'hand'
export type InteractionMode = 'idle' | 'panning' | 'dragging' | 'marquee' | 'connecting'
export type Cursor = 'default' | 'move' | 'grab' | 'grabbing' | 'crosshair'

/** Things that are drawn while a gesture is in progress. `marquee` is in screen coordinates. */
export interface Overlay {
  connecting: { from: Point; to: Point } | null
  marquee: Rect | null
}

export interface DragState {
  start: Point
  origins: Map<string, Point>
  moved: boolean
}

const ZOOM_PER_PIXEL = 0.0015

/**
 * Turns pointer, wheel and keyboard input into store mutations. It holds no DOM references and
 * no state of its own beyond the gesture in progress.
 */
export class FlowController {
  readonly store: FlowStore
  mode: InteractionMode = 'idle'
  tool: Tool = 'select'
  cursor: Cursor = 'default'

  readonly #host: ControllerHost
  readonly #panOnDrag: boolean
  readonly #listeners = new Set<() => void>()
  #spaceHeld = false
  #pointer: Point | null = null
  #pan: { start: Point; viewport: Viewport } | null = null
  #drag: DragState | null = null
  #marquee: { start: Point; base: Set<string> } | null = null
  #marqueeRect: Rect | null = null
  #connecting: { from: EdgeEndpoint; to: Point } | null = null

  constructor(host: ControllerHost, { panOnDrag = true }: ControllerOptions = {}) {
    this.#host = host
    this.store = host.store
    this.#panOnDrag = panOnDrag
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
      marquee: this.#marqueeRect
    }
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
    const hit = hitTest(this.store, world, this.store.viewport.zoom)

    if (hit?.kind === 'port') {
      this.#connecting = { from: { node: hit.node, port: hit.port }, to: world }
      this.#setMode('connecting')
      return
    }

    if (hit?.kind === 'node' || hit?.kind === 'edge') {
      const id = hit.id
      if (event.shiftKey) this.store.toggleInSelection(id)
      else if (!this.store.selection.has(id)) this.store.setSelection([id])

      if (hit.kind === 'node' && this.store.selection.has(id)) this.#startDrag(world)
      return
    }

    if (event.shiftKey || !this.#panOnDrag) this.#startMarquee(pointer, event.shiftKey)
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
          const dx = world.x - this.#drag.start.x
          const dy = world.y - this.#drag.start.y
          if (dx !== 0 || dy !== 0 || this.#drag.moved) {
            this.#drag.moved = true
            this.store.setNodePositions(
              [...this.#drag.origins].map(
                ([id, origin]) => [id, { x: origin.x + dx, y: origin.y + dy }] as const
              )
            )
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
        break
      case 'connecting': {
        const connecting = this.#connecting
        this.#connecting = null
        if (connecting && this.#pointer) {
          const world = screenToWorld(this.store.viewport, this.#pointer)
          const hit = hitTest(this.store, world, this.store.viewport.zoom)
          if (hit?.kind === 'port')
            this.store.connect(connecting.from, { node: hit.node, port: hit.port })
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

  /** The gesture was interrupted (pointercancel, the window lost focus, Escape). */
  cancelGesture(): void {
    if (this.mode === 'dragging') {
      this.store.cancel()
      this.#drag = null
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
    const factor = Math.exp(-event.deltaY * unit * ZOOM_PER_PIXEL)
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
    if (primary && event.code === 'KeyA') {
      this.store.selectAll()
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

  fitView(): void {
    this.store.fitView(this.#host.getSize(), 64)
  }

  /** Add a node of the given type in the middle of the view and select it. Returns its id. */
  addNodeAtCenter(type: string): string {
    const size = this.#host.getSize()
    const world = screenToWorld(this.store.viewport, { x: size.width / 2, y: size.height / 2 })
    const node = this.store.addNodeAt(type, world)
    this.store.setSelection([node.id])
    return node.id
  }

  /* ------------------------------------------------------------------------------------------------
   * Gestures
   * --------------------------------------------------------------------------------------------- */

  #startPan(pointer: Point): void {
    this.#pan = { start: pointer, viewport: { ...this.store.viewport } }
    this.#setMode('panning')
  }

  #startDrag(world: Point): void {
    this.store.begin()
    const origins = new Map<string, Point>()
    for (const id of this.store.selection) {
      const node = this.store.getNode(id)
      if (node) origins.set(id, { ...node.position })
    }
    this.#drag = { start: world, origins, moved: false }
    this.#setMode('dragging')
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
    for (const node of this.store.queryNodes(world)) ids.add(node.id)
    this.store.setSelection(ids)
  }

  #updateHover(pointer: Point): void {
    const world = screenToWorld(this.store.viewport, pointer)
    this.store.setHover(hitTest(this.store, world, this.store.viewport.zoom))
    this.#refreshCursor()
    this.#changed()
  }

  #setMode(mode: InteractionMode): void {
    if (this.mode === mode) return
    this.mode = mode
    this.#refreshCursor()
    this.#changed()
  }

  #refreshCursor(): void {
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
              : hover?.kind === 'port'
                ? 'crosshair'
                : hover?.kind === 'node'
                  ? 'move'
                  : 'default'
  }

  #changed(): void {
    for (const listener of this.#listeners) listener()
    this.#host.requestRender()
  }
}
