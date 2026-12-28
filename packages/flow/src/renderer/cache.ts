import type { FlowFrame } from '../core'

interface CacheKey {
  width: number
  height: number
  dpr: number
  viewportX: number
  viewportY: number
  zoom: number
  sceneVersion: number
  dragIds: ReadonlySet<string> | null
}

/**
 * Offscreen backing store for the static background layer (grid + non-dragged edges & nodes).
 * Allows hover, focus dimming, marquee selection and node drags to reuse the static scene with a
 * single `drawImage` blit instead of repainting thousands of items.
 */
export class StaticLayerCache {
  canvas: HTMLCanvasElement | null = null
  ctx: CanvasRenderingContext2D | null = null
  #key: CacheKey | null = null

  constructor() {
    if (typeof document === 'undefined') return
    const offscreen = document.createElement('canvas')
    const ctx = offscreen.getContext('2d', { alpha: false })
    if (ctx) {
      this.canvas = offscreen
      this.ctx = ctx
    }
  }

  get available(): boolean {
    return this.canvas !== null && this.ctx !== null
  }

  resize(pixelWidth: number, pixelHeight: number): void {
    if (!this.canvas) return
    if (this.canvas.width !== pixelWidth) this.canvas.width = pixelWidth
    if (this.canvas.height !== pixelHeight) this.canvas.height = pixelHeight
    this.#key = null
  }

  isValid(frame: FlowFrame, isDragging: boolean): boolean {
    const key = this.#key
    if (!key || !this.canvas) return false
    if (
      key.width !== this.canvas.width ||
      key.height !== this.canvas.height ||
      key.dpr !== frame.dpr ||
      key.viewportX !== frame.viewport.x ||
      key.viewportY !== frame.viewport.y ||
      key.zoom !== frame.viewport.zoom
    ) {
      return false
    }
    return isDragging
      ? key.dragIds === frame.draggingIds
      : key.dragIds === null && key.sceneVersion === frame.sceneVersion
  }

  commit(frame: FlowFrame, isDragging: boolean): void {
    if (!this.canvas) return
    this.#key = {
      width: this.canvas.width,
      height: this.canvas.height,
      dpr: frame.dpr,
      viewportX: frame.viewport.x,
      viewportY: frame.viewport.y,
      zoom: frame.viewport.zoom,
      sceneVersion: frame.sceneVersion,
      dragIds: isDragging ? frame.draggingIds : null
    }
  }

  invalidate(): void {
    this.#key = null
  }

  dispose(): void {
    this.#key = null
    if (this.canvas) {
      this.canvas.width = 0
      this.canvas.height = 0
      this.canvas = null
      this.ctx = null
    }
  }
}
