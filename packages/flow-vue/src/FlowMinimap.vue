<script setup lang="ts">
import { visibleWorldRect, type FlowStore, type Rect, type Size } from '@auxer/flow'
import { resolveTheme, type CanvasTheme, type ThemeOverrides } from '@auxer/flow/renderer'
import { computed, onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue'

import { useFlowOptional } from './context'
import { enUS } from './locale'

const props = withDefaults(
  defineProps<{
    store: FlowStore
    /** Current size of the main canvas in CSS pixels. */
    canvasSize: Size
    width?: number
    height?: number
    theme?: ThemeOverrides
  }>(),
  {
    width: 184,
    height: 120
  }
)

const flow = useFlowOptional()
const ariaLabel = computed(() => (flow?.messages.value ?? enUS).minimap.ariaLabel)

const minimap = useTemplateRef<HTMLCanvasElement>('minimap')
let offscreen: HTMLCanvasElement | null = null
let offCtx: CanvasRenderingContext2D | null = null
let cachedVersion = -1
let cachedBounds: Rect | null = null
let dragging = false
let framePending = false
let unsubscribe: (() => void) | null = null

const PAD = 10

const resolvedTheme = (): CanvasTheme => resolveTheme(props.theme)

const worldToMini = (bounds: Rect) => {
  const innerW = props.width - PAD * 2
  const innerH = props.height - PAD * 2
  const scale = Math.min(innerW / Math.max(bounds.width, 1), innerH / Math.max(bounds.height, 1))
  const offsetX = PAD + (innerW - bounds.width * scale) / 2 - bounds.x * scale
  const offsetY = PAD + (innerH - bounds.height * scale) / 2 - bounds.y * scale
  return { scale, offsetX, offsetY }
}

const rebuildStatic = (dpr: number) => {
  if (!offscreen) {
    offscreen = document.createElement('canvas')
    offCtx = offscreen.getContext('2d', { alpha: false })
  }
  if (!offscreen || !offCtx) return

  const pw = Math.max(1, Math.round(props.width * dpr))
  const ph = Math.max(1, Math.round(props.height * dpr))
  if (offscreen.width !== pw) offscreen.width = pw
  if (offscreen.height !== ph) offscreen.height = ph

  const theme = resolvedTheme()
  offCtx.setTransform(1, 0, 0, 1, 0, 0)
  offCtx.fillStyle = theme.background
  offCtx.fillRect(0, 0, pw, ph)

  const bounds = props.store.contentBounds()
  cachedBounds = bounds
  cachedVersion = props.store.sceneVersion
  if (!bounds) return

  const { scale, offsetX, offsetY } = worldToMini(bounds)
  offCtx.setTransform(dpr, 0, 0, dpr, 0, 0)

  // Group nodes by fill color for fast minimap rasterization (50k nodes in ~3ms).
  const byFill = new Map<string, Array<{ x: number; y: number; w: number; h: number }>>()
  for (const node of props.store.nodes.values()) {
    const fill = theme.nodeFillByType[node.type] ?? '#9aa5b1'
    let list = byFill.get(fill)
    if (!list) byFill.set(fill, (list = []))
    list.push({
      x: node.position.x * scale + offsetX,
      y: node.position.y * scale + offsetY,
      w: Math.max(1.5, node.width * scale),
      h: Math.max(1.2, node.height * scale)
    })
  }

  for (const [fill, rects] of byFill) {
    offCtx.fillStyle = fill
    for (let index = 0; index < rects.length; index++) {
      const r = rects[index] as { x: number; y: number; w: number; h: number }
      offCtx.fillRect(r.x, r.y, r.w, r.h)
    }
  }
}

const draw = () => {
  framePending = false
  const canvas = minimap.value
  if (!canvas) return
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) return

  const dpr = window.devicePixelRatio || 1
  const pw = Math.max(1, Math.round(props.width * dpr))
  const ph = Math.max(1, Math.round(props.height * dpr))
  if (canvas.width !== pw) canvas.width = pw
  if (canvas.height !== ph) canvas.height = ph

  if (cachedVersion !== props.store.sceneVersion || !offscreen) {
    rebuildStatic(dpr)
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0)
  if (offscreen) ctx.drawImage(offscreen, 0, 0)

  const bounds = cachedBounds
  if (!bounds || props.canvasSize.width <= 0 || props.canvasSize.height <= 0) return

  const { scale, offsetX, offsetY } = worldToMini(bounds)
  const visible = visibleWorldRect(props.store.viewport, props.canvasSize)
  const vx = visible.x * scale + offsetX
  const vy = visible.y * scale + offsetY
  const vw = Math.max(6, visible.width * scale)
  const vh = Math.max(6, visible.height * scale)

  const theme = resolvedTheme()
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = theme.marqueeFill
  ctx.fillRect(vx, vy, vw, vh)
  ctx.lineWidth = 1.5
  ctx.strokeStyle = theme.selection
  ctx.strokeRect(vx, vy, vw, vh)
}

const schedule = () => {
  if (framePending) return
  framePending = true
  requestAnimationFrame(draw)
}

const centerViewportAt = (event: PointerEvent) => {
  const canvas = minimap.value
  const bounds = cachedBounds
  if (!canvas || !bounds || props.canvasSize.width <= 0 || props.canvasSize.height <= 0) return

  const rect = canvas.getBoundingClientRect()
  const mx = event.clientX - rect.left
  const my = event.clientY - rect.top
  const { scale, offsetX, offsetY } = worldToMini(bounds)
  const worldX = (mx - offsetX) / scale
  const worldY = (my - offsetY) / scale
  const { zoom } = props.store.viewport

  props.store.setViewport({
    x: props.canvasSize.width / 2 - worldX * zoom,
    y: props.canvasSize.height / 2 - worldY * zoom,
    zoom
  })
}

const onPointerDown = (event: PointerEvent) => {
  if (event.button !== 0) return
  dragging = true
  minimap.value?.setPointerCapture(event.pointerId)
  centerViewportAt(event)
}

const onPointerMove = (event: PointerEvent) => {
  if (!dragging) return
  centerViewportAt(event)
}

const onPointerUp = (event: PointerEvent) => {
  if (!dragging) return
  dragging = false
  if (minimap.value?.hasPointerCapture(event.pointerId)) {
    minimap.value.releasePointerCapture(event.pointerId)
  }
}

const bind = () => {
  unsubscribe?.()
  cachedVersion = -1
  unsubscribe = props.store.subscribe((change) => {
    if (change.type === 'nodes' || change.type === 'document' || change.type === 'viewport') {
      schedule()
    }
  })
  schedule()
}

onMounted(bind)
watch(() => props.store, bind)
watch(
  () => props.theme,
  () => {
    cachedVersion = -1
    schedule()
  }
)
watch(() => [props.canvasSize.width, props.canvasSize.height], schedule)

onBeforeUnmount(() => {
  unsubscribe?.()
  unsubscribe = null
  if (offscreen) {
    offscreen.width = 0
    offscreen.height = 0
    offscreen = null
    offCtx = null
  }
})
</script>

<template>
  <aside class="flow-minimap" :aria-label="ariaLabel">
    <canvas
      ref="minimap"
      class="flow-minimap__canvas"
      :style="{ width: `${width}px`, height: `${height}px` }"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
    />
  </aside>
</template>

<style scoped lang="scss">
.flow-minimap {
  position: absolute;
  left: 12px;
  bottom: 12px;
  overflow: hidden;
  border: 1px solid var(--auxer-border, rgb(0 0 0 / 12%));
  border-radius: 8px;
  background: var(--auxer-hud-bg, rgb(255 255 255 / 92%));
  box-shadow: 0 2px 12px rgb(0 0 0 / 12%);
  user-select: none;
}

.flow-minimap__canvas {
  display: block;
  cursor: pointer;
  touch-action: none;
}
</style>
