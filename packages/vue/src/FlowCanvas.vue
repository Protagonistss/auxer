<script setup lang="ts">
import {
  buildFrame,
  FlowController,
  screenToWorld,
  worldToScreen,
  type EditTarget,
  type FlowStore,
  type FrameStats,
  type KeyInfo,
  type Overlay,
  type PointerInfo,
  type Size
} from '@auxer/core'
import { CanvasRenderer, SvgRenderer, type CanvasTheme, type FlowRenderer } from '@auxer/renderer'
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'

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

export type RenderBackend = 'canvas' | 'svg'
export type RendererFactory = (
  target: HTMLCanvasElement | SVGSVGElement,
  store: FlowStore
) => FlowRenderer

const props = withDefaults(
  defineProps<{
    store: FlowStore
    /** Rendering backend: high-throughput Canvas 2D or vector accessible SVG. Defaults to `'canvas'`. */
    backend?: RenderBackend
    /** Disable user edits (dragging, resizing, connecting, deleting, dropping) while keeping pan/zoom/select. */
    readonly?: boolean
    /** Dim unrelated nodes/edges and highlight incident neighborhood on hover or selection. */
    focusNeighborhood?: boolean
    /** Enable smart alignment snapping & guide lines while dragging nodes. */
    snap?: boolean
    /** Optional theme overrides passed to the renderer. */
    theme?: Partial<CanvasTheme>
    /** Custom renderer backend factory (e.g. WebGL). Overrides `backend`. */
    createRenderer?: RendererFactory
  }>(),
  {
    backend: 'canvas',
    readonly: false,
    focusNeighborhood: true,
    snap: true
  }
)

const emit = defineEmits<{
  stats: [stats: CanvasStats]
  resize: [size: Size]
}>()

const flow = useFlow()
const surface = useTemplateRef<HTMLDivElement>('surface')
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const svg = useTemplateRef<SVGSVGElement>('svg')
const inlineInput = useTemplateRef<HTMLInputElement>('inlineInput')

const cursor = shallowRef('default')
const isDragOver = shallowRef(false)

interface InlineEditorState {
  target: EditTarget
  x: number
  y: number
  width: number
}

const editing = shallowRef<InlineEditorState | null>(null)
const draftLabel = ref('')

let renderer: FlowRenderer | null = null
let controller: FlowController | null = null
let observer: ResizeObserver | null = null
let unsubscribers: Array<() => void> = []
let size: Size = { width: 0, height: 0 }
let dpr = 1

/* ------------------------------------------------------------------------------------------------
 * Inline label editing
 * --------------------------------------------------------------------------------------------- */

const openInlineEditor = async (target: EditTarget) => {
  if (props.readonly) return
  if (target.kind === 'node') {
    const node = props.store.getNode(target.id)
    if (!node) return
    const center = worldToScreen(props.store.viewport, {
      x: node.position.x + node.width / 2,
      y: node.position.y + node.height / 2
    })
    draftLabel.value = node.label
    editing.value = {
      target,
      x: center.x,
      y: center.y,
      width: Math.max(104, Math.min(260, node.width * props.store.viewport.zoom))
    }
  } else {
    const edge = props.store.getEdge(target.id)
    const geo = props.store.edgeGeometry(target.id)
    if (!edge || !geo) return
    const pos = worldToScreen(props.store.viewport, geo.labelPosition)
    draftLabel.value = edge.label ?? ''
    editing.value = { target, x: pos.x, y: pos.y, width: 140 }
  }
  await nextTick()
  inlineInput.value?.focus()
  inlineInput.value?.select()
}

const commitInlineEditor = () => {
  const current = editing.value
  if (!current) return
  editing.value = null
  const value = draftLabel.value.trim()
  if (current.target.kind === 'node') {
    if (value) props.store.updateNode(current.target.id, { label: value })
  } else {
    props.store.updateEdge(current.target.id, { label: value || undefined })
  }
}

const cancelInlineEditor = () => {
  editing.value = null
}

/* ------------------------------------------------------------------------------------------------
 * Rendering, on demand
 * --------------------------------------------------------------------------------------------- */

const IDLE_OVERLAY: Overlay = { connecting: null, marquee: null }

let framePending = false
let framesDrawn = 0
const frameTimes: number[] = []
let lastFrame: CanvasStats | null = null
let lastStatsAt = 0
let statsTimer: ReturnType<typeof setTimeout> | null = null

const render = () => {
  framePending = false
  if (!renderer) return

  const started = performance.now()
  const frame = buildFrame(props.store, {
    size,
    dpr,
    overlay: controller?.overlay ?? IDLE_OVERLAY,
    draggingIds: controller?.draggingIds,
    focusNeighborhood: props.focusNeighborhood,
    showResizeHandles: !props.readonly
  })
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
  if (statsTimer === null) statsTimer = setTimeout(emitStats, 200 - (now - lastStatsAt))
}

const measure = () => {
  const element = surface.value
  if (!element) return
  const rect = element.getBoundingClientRect()
  size = { width: rect.width, height: rect.height }
  dpr = window.devicePixelRatio || 1
  emit('resize', { ...size })
  invalidate()
}

/* ------------------------------------------------------------------------------------------------
 * Input
 * --------------------------------------------------------------------------------------------- */

const pointerInfo = (event: MouseEvent | PointerEvent, rect: DOMRect): PointerInfo => ({
  x: event.clientX - rect.left,
  y: event.clientY - rect.top,
  button: event.button,
  buttons: event.buttons,
  shiftKey: event.shiftKey,
  altKey: event.altKey,
  ctrlKey: event.ctrlKey,
  metaKey: event.metaKey,
  pointerId: 'pointerId' in event ? event.pointerId : 1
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
  const element = surface.value
  if (!element || !controller) return
  if (editing.value) commitInlineEditor()
  element.focus({ preventScroll: true })
  element.setPointerCapture(event.pointerId)
  controller.pointerDown(pointerInfo(event, element.getBoundingClientRect()))
}

const onPointerMove = (event: PointerEvent) => {
  const element = surface.value
  if (!element || !controller) return
  const rect = element.getBoundingClientRect()
  const coalesced = event.getCoalescedEvents?.()
  const latest =
    coalesced && coalesced.length > 0 ? (coalesced[coalesced.length - 1] as PointerEvent) : event
  controller.pointerMove(pointerInfo(latest, rect))
}

const onPointerUp = (event: PointerEvent) => {
  controller?.pointerUp()
  if (surface.value?.hasPointerCapture(event.pointerId))
    surface.value.releasePointerCapture(event.pointerId)
}

const onDoubleClick = (event: MouseEvent) => {
  const element = surface.value
  if (!element || !controller) return
  controller.doubleClick(pointerInfo(event, element.getBoundingClientRect()))
}

const onWheel = (event: WheelEvent) => {
  const element = surface.value
  if (!element || !controller) return
  if (editing.value) commitInlineEditor()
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
  if (editing.value) return
  if (controller?.keyDown(keyInfo(event))) event.preventDefault()
}

const onKeyUp = (event: KeyboardEvent) => {
  if (editing.value) return
  if (controller?.keyUp(keyInfo(event))) event.preventDefault()
}

const onBlur = () => controller?.cancelGesture()

/* ------------------------------------------------------------------------------------------------
 * Dropping node types from the palette
 * --------------------------------------------------------------------------------------------- */

useDropTarget(surface, {
  canDrop: ({ source }) => !props.readonly && Boolean(carriedNodeType(source)),
  onDragEnter: () => {
    isDragOver.value = true
  },
  onDragLeave: () => {
    isDragOver.value = false
  },
  onDrop: ({ source, location }) => {
    isDragOver.value = false
    if (props.readonly) return
    const type = carriedNodeType(source)
    const element = surface.value
    if (!type || !element) return

    const rect = element.getBoundingClientRect()
    const world = screenToWorld(props.store.viewport, {
      x: location.current.input.clientX - rect.left,
      y: location.current.input.clientY - rect.top
    })

    props.store.transaction(() => {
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

let hostEl: HTMLDivElement | null = null

const mount = () => {
  const container = surface.value
  const target = props.backend === 'svg' ? svg.value : canvas.value
  if (!container || !target) return

  hostEl = container
  renderer = props.createRenderer
    ? props.createRenderer(target, props.store)
    : props.backend === 'svg'
      ? new SvgRenderer(target as SVGSVGElement, {
          nodeTypes: props.store.nodeTypes,
          theme: props.theme
        })
      : new CanvasRenderer(target as HTMLCanvasElement, {
          nodeTypes: props.store.nodeTypes,
          theme: props.theme
        })

  controller = new FlowController(
    {
      store: props.store,
      getSize: () => size,
      requestRender: invalidate,
      onEditRequest: (editTarget) => {
        void openInlineEditor(editTarget)
      }
    },
    { readonly: props.readonly, snap: props.snap }
  )
  flow.controller.value = controller

  unsubscribers.push(props.store.subscribe(invalidate))
  unsubscribers.push(
    controller.subscribe(() => {
      cursor.value = controller?.cursor ?? 'default'
    })
  )

  container.addEventListener('wheel', onWheel, { passive: false })
  observer = new ResizeObserver(measure)
  observer.observe(container)
  window.addEventListener('resize', measure)
  window.addEventListener('blur', onBlur)
  document.addEventListener('visibilitychange', onBlur)

  measure()
}

const teardown = () => {
  editing.value = null
  for (const unsubscribe of unsubscribers) unsubscribe()
  unsubscribers = []
  observer?.disconnect()
  observer = null
  hostEl?.removeEventListener('wheel', onWheel)
  window.removeEventListener('resize', measure)
  window.removeEventListener('blur', onBlur)
  document.removeEventListener('visibilitychange', onBlur)
  if (statsTimer !== null) clearTimeout(statsTimer)
  statsTimer = null
  controller = null
  renderer?.dispose()
  renderer = null
  hostEl = null
  flow.controller.value = null
}

onMounted(mount)

watch(
  () => props.readonly,
  (readonly) => {
    controller?.setReadonly(readonly)
    if (readonly) editing.value = null
    invalidate()
  }
)

watch(
  () => props.snap,
  (snap) => {
    controller?.setSnap(snap)
  }
)

watch(
  () => props.focusNeighborhood,
  () => {
    invalidate()
  }
)

watch(
  () => [props.store, props.backend, props.theme, props.createRenderer] as const,
  async () => {
    teardown()
    await nextTick()
    mount()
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
  <div
    ref="surface"
    class="flow-surface"
    :class="{ 'is-drop-target': isDragOver }"
    :style="{ cursor }"
    tabindex="0"
    aria-label="Flow chart canvas"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onBlur"
    @dblclick="onDoubleClick"
    @keydown="onKeyDown"
    @keyup="onKeyUp"
  >
    <canvas v-if="backend === 'canvas'" ref="canvas" class="flow-canvas" />
    <svg v-else ref="svg" class="flow-canvas" />

    <input
      v-if="editing"
      ref="inlineInput"
      v-model="draftLabel"
      class="flow-inline-editor"
      type="text"
      :style="{
        left: `${editing.x}px`,
        top: `${editing.y}px`,
        width: `${editing.width}px`
      }"
      @pointerdown.stop
      @dblclick.stop
      @keydown.enter.prevent="commitInlineEditor"
      @keydown.escape.prevent="cancelInlineEditor"
      @blur="commitInlineEditor"
    />
  </div>
</template>

<style scoped lang="scss">
.flow-surface {
  position: relative;
  width: 100%;
  height: 100%;
  outline: none;
  touch-action: none;
  user-select: none;

  &.is-drop-target {
    box-shadow: inset 0 0 0 2px rgb(24 160 88 / 60%);
  }
}

.flow-canvas {
  display: block;
  width: 100%;
  height: 100%;
}

.flow-inline-editor {
  position: absolute;
  transform: translate(-50%, -50%);
  height: 28px;
  padding: 0 8px;
  border: 2px solid #18a058;
  border-radius: 6px;
  background: #ffffff;
  color: rgb(0 0 0 / 88%);
  font-size: 13px;
  text-align: center;
  box-shadow: 0 4px 12px rgb(0 0 0 / 16%);
  outline: none;
}
</style>
