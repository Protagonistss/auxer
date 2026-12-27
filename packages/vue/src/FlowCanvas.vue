<script setup lang="ts">
import {
  buildFrame,
  FlowController,
  screenToWorld,
  type FlowStore,
  type FrameStats,
  type KeyInfo,
  type Overlay,
  type PointerInfo
} from '@auxer/core'
import { CanvasRenderer } from '@auxer/renderer'
import { onBeforeUnmount, onMounted, shallowRef, useTemplateRef, watch } from 'vue'

import { useFlow } from './context'
import { carriedNodeType, useDropTarget } from './dragAndDrop'

/** What the canvas reports about its rendering, at most a few times per second. */
export interface CanvasStats extends FrameStats {
  /** Frames drawn during the last second; `0` means nothing needed repainting. */
  fps: number
  /** CPU time spent in the last frame. */
  frameMs: number
  zoom: number
}

const props = defineProps<{
  store: FlowStore
}>()

const emit = defineEmits<{
  stats: [stats: CanvasStats]
}>()

const flow = useFlow()
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')

const cursor = shallowRef('default')
const isDragOver = shallowRef(false)

let renderer: CanvasRenderer | null = null
let controller: FlowController | null = null
let observer: ResizeObserver | null = null
let unsubscribers: Array<() => void> = []
let size = { width: 0, height: 0 }
let dpr = 1

/* ------------------------------------------------------------------------------------------------
 * Rendering, on demand
 * --------------------------------------------------------------------------------------------- */

const IDLE_OVERLAY: Overlay = { connecting: null, marquee: null }

let framePending = false
let framesDrawn = 0
/** Timestamps of the frames drawn during the last second. */
const frameTimes: number[] = []
let lastFrame: CanvasStats | null = null
let lastStatsAt = 0
let statsTimer: ReturnType<typeof setTimeout> | null = null

const render = () => {
  framePending = false
  if (!renderer) return

  const started = performance.now()
  const frame = buildFrame(props.store, { size, dpr, overlay: controller?.overlay ?? IDLE_OVERLAY })
  renderer.render(frame)
  framesDrawn++

  lastFrame = {
    ...frame.stats,
    frameMs: performance.now() - started,
    fps: 0,
    zoom: props.store.viewport.zoom
  }
  const now = performance.now()
  frameTimes.push(now)
  while (frameTimes.length > 0 && now - (frameTimes[0] as number) > 1000) frameTimes.shift()
  if (lastFrame) lastFrame.fps = frameTimes.length
  scheduleStats(now)
}

/** Never queue two frames, and never spin while nothing changes. */
const invalidate = () => {
  if (framePending) return
  framePending = true
  requestAnimationFrame(render)
}

const emitStats = () => {
  statsTimer = null
  lastStatsAt = performance.now()
  if (lastFrame) emit('stats', { ...lastFrame })
}

const scheduleStats = (now: number) => {
  if (now - lastStatsAt >= 200) {
    emitStats()
    return
  }
  // Also report the last frame of a burst, once the burst is over.
  if (statsTimer === null) statsTimer = setTimeout(emitStats, 200 - (now - lastStatsAt))
}

const measure = () => {
  const element = canvas.value
  if (!element) return
  const rect = element.getBoundingClientRect()
  size = { width: rect.width, height: rect.height }
  dpr = window.devicePixelRatio || 1
  invalidate()
}

/* ------------------------------------------------------------------------------------------------
 * Input
 * --------------------------------------------------------------------------------------------- */

const pointerInfo = (event: PointerEvent, rect: DOMRect): PointerInfo => ({
  x: event.clientX - rect.left,
  y: event.clientY - rect.top,
  button: event.button,
  buttons: event.buttons,
  shiftKey: event.shiftKey,
  altKey: event.altKey,
  ctrlKey: event.ctrlKey,
  metaKey: event.metaKey,
  pointerId: event.pointerId
})

const keyInfo = (event: KeyboardEvent): KeyInfo => ({
  key: event.key,
  code: event.code,
  shiftKey: event.shiftKey,
  ctrlKey: event.ctrlKey,
  metaKey: event.metaKey,
  altKey: event.altKey
})

const onPointerDown = (event: PointerEvent) => {
  const element = canvas.value
  if (!element || !controller) return
  element.focus({ preventScroll: true })
  element.setPointerCapture(event.pointerId)
  controller.pointerDown(pointerInfo(event, element.getBoundingClientRect()))
}

const onPointerMove = (event: PointerEvent) => {
  const element = canvas.value
  if (!element || !controller) return
  const rect = element.getBoundingClientRect()
  // While hovering only the newest position matters; during a gesture every coalesced one does.
  const events = controller.mode === 'idle' ? [event] : (event.getCoalescedEvents?.() ?? [event])
  for (const each of events) controller.pointerMove(pointerInfo(each, rect))
}

const onPointerUp = (event: PointerEvent) => {
  controller?.pointerUp()
  if (canvas.value?.hasPointerCapture(event.pointerId))
    canvas.value.releasePointerCapture(event.pointerId)
}

const onWheel = (event: WheelEvent) => {
  const element = canvas.value
  if (!element || !controller) return
  event.preventDefault()
  const rect = element.getBoundingClientRect()
  controller.wheel({
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
    deltaX: event.deltaX,
    deltaY: event.deltaY,
    deltaMode: event.deltaMode as 0 | 1 | 2,
    ctrlKey: event.ctrlKey
  })
}

const onKeyDown = (event: KeyboardEvent) => {
  if (controller?.keyDown(keyInfo(event))) event.preventDefault()
}

const onKeyUp = (event: KeyboardEvent) => {
  if (controller?.keyUp(keyInfo(event))) event.preventDefault()
}

const onBlur = () => controller?.cancelGesture()

/* ------------------------------------------------------------------------------------------------
 * Dropping node types from the palette
 * --------------------------------------------------------------------------------------------- */

useDropTarget(canvas, {
  canDrop: ({ source }) => Boolean(carriedNodeType(source)),
  onDragEnter: () => {
    isDragOver.value = true
  },
  onDragLeave: () => {
    isDragOver.value = false
  },
  onDrop: ({ source, location }) => {
    isDragOver.value = false
    const type = carriedNodeType(source)
    const element = canvas.value
    if (!type || !element) return

    const rect = element.getBoundingClientRect()
    const world = screenToWorld(props.store.viewport, {
      x: location.current.input.clientX - rect.left,
      y: location.current.input.clientY - rect.top
    })

    props.store.transaction(() => {
      // Dropping while a single node is selected chains the new node behind it.
      const anchor =
        props.store.selection.size === 1
          ? props.store.getNode([...props.store.selection][0])
          : undefined
      const node = props.store.addNodeAt(type, world)
      if (anchor) {
        props.store.connect({ node: anchor.id, port: 'out' }, { node: node.id, port: 'in' })
      }
      props.store.setSelection([node.id])
    })
  }
})

/* ------------------------------------------------------------------------------------------------
 * Lifecycle
 * --------------------------------------------------------------------------------------------- */

let element: HTMLCanvasElement | null = null

const mount = (target: HTMLCanvasElement) => {
  element = target
  renderer = new CanvasRenderer(target, { nodeTypes: props.store.nodeTypes })
  controller = new FlowController({
    store: props.store,
    getSize: () => size,
    requestRender: invalidate
  })
  flow.controller.value = controller

  unsubscribers.push(props.store.subscribe(invalidate))
  unsubscribers.push(
    controller.subscribe(() => {
      cursor.value = controller?.cursor ?? 'default'
    })
  )

  // The wheel listener has to cancel page scrolling, which a passive listener cannot do.
  target.addEventListener('wheel', onWheel, { passive: false })
  observer = new ResizeObserver(measure)
  observer.observe(target)
  window.addEventListener('resize', measure)
  window.addEventListener('blur', onBlur)
  document.addEventListener('visibilitychange', onBlur)

  measure()
}

const teardown = () => {
  for (const unsubscribe of unsubscribers) unsubscribe()
  unsubscribers = []
  observer?.disconnect()
  observer = null
  element?.removeEventListener('wheel', onWheel)
  window.removeEventListener('resize', measure)
  window.removeEventListener('blur', onBlur)
  document.removeEventListener('visibilitychange', onBlur)
  if (statsTimer !== null) clearTimeout(statsTimer)
  statsTimer = null
  controller = null
  renderer = null
  element = null
  flow.controller.value = null
}

onMounted(() => {
  if (canvas.value) mount(canvas.value)
})

// The store can be swapped, e.g. when a demo loads another diagram.
watch(
  () => props.store,
  () => {
    teardown()
    if (canvas.value) mount(canvas.value)
  }
)

onBeforeUnmount(teardown)

defineExpose({
  fitView: () => controller?.fitView(),
  invalidate,
  getController: () => controller,
  /** Number of frames drawn so far; lets a benchmark check that idle time draws nothing. */
  getFrameCount: () => framesDrawn,
  /** Size of the canvas in CSS pixels. */
  getSize: () => ({ ...size }),
  /** CPU time of the most recently drawn frame. */
  getLastFrameMs: () => lastFrame?.frameMs ?? 0
})
</script>

<template>
  <canvas
    ref="canvas"
    class="flow-canvas"
    :class="{ 'is-drop-target': isDragOver }"
    :style="{ cursor }"
    tabindex="0"
    aria-label="Flow chart canvas"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onBlur"
    @keydown="onKeyDown"
    @keyup="onKeyUp"
  />
</template>

<style scoped lang="scss">
.flow-canvas {
  display: block;
  width: 100%;
  height: 100%;
  outline: none;
  touch-action: none;
  user-select: none;

  &.is-drop-target {
    box-shadow: inset 0 0 0 2px rgb(24 160 88 / 60%);
  }
}
</style>
