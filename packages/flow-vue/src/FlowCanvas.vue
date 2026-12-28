<script setup lang="ts">
import {
  buildFrame,
  FlowController,
  screenToWorld,
  worldToScreen,
  type Change,
  type EditTarget,
  type FlowEdge,
  type FlowNode,
  type FlowStore,
  type FrameStats,
  type Hover,
  type KeyInfo,
  type Overlay,
  type PointerInfo,
  type PortDefinition,
  type Size,
  type Viewport,
  type WheelBehavior
} from '@auxer/flow'
import {
  CanvasRenderer,
  SvgRenderer,
  type FlowRenderer,
  type ThemeOverrides
} from '@auxer/flow/renderer'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  useTemplateRef,
  watch
} from 'vue'

import { useFlowOptional } from './context'
import { useNodeDropTarget } from './dragAndDrop'
import { enUS } from './locale'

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

/** What the user may do on the canvas. */
export type InteractionMode =
  /** Everything: hover, select, pan, zoom, drag, connect, resize, delete, drop. */
  | 'edit'
  /** Hover, select, pan and zoom; no edits. */
  | 'select'
  /** A static picture: no input handling, not focusable. */
  | 'none'

/** Who owns the viewport. */
export type ViewportMode =
  /** The user pans and zooms freely. */
  | 'free'
  /** The canvas keeps the content fitted to its size and ignores the wheel, so the page keeps scrolling. */
  | 'fit'

/** Imperative handle of a `FlowCanvas` instance, available through a template ref. */
export interface FlowCanvasHandle {
  fitView(): void
  invalidate(): void
  getController(): FlowController | null
  /** Number of frames drawn so far; lets a benchmark check that idle time draws nothing. */
  getFrameCount(): number
  /** Size of the canvas in CSS pixels. */
  getSize(): Size
  /** CPU time of the most recently drawn frame. */
  getLastFrameMs(): number
}

const props = withDefaults(
  defineProps<{
    store: FlowStore
    /** Rendering backend: high-throughput Canvas 2D or vector accessible SVG. Defaults to `'canvas'`. */
    backend?: RenderBackend
    /** Defaults to `'edit'`. */
    interaction?: InteractionMode
    /** Defaults to `'free'`. */
    viewport?: ViewportMode
    /** How wheel/trackpad events affect the viewport. Defaults to `'zoom'`. */
    wheelBehavior?: WheelBehavior
    /** Open the built-in inline label editor on double-click. Defaults to `true`; turn it off to answer `editRequest` with your own editor. */
    inlineEdit?: boolean
    /** What assistive technology announces when `interaction` is `'none'`. Defaults to a node and edge count. */
    ariaLabel?: string
    /** Dim unrelated nodes/edges and highlight incident neighborhood on hover or selection. */
    focusNeighborhood?: boolean
    /** Enable smart alignment snapping & guide lines while dragging nodes. */
    snap?: boolean
    /** Optional theme overrides passed to the renderer, down to a single color. */
    theme?: ThemeOverrides
    /** Custom renderer backend factory (e.g. WebGL). Overrides `backend`. */
    createRenderer?: RendererFactory
  }>(),
  {
    backend: 'canvas',
    interaction: 'edit',
    viewport: 'free',
    wheelBehavior: 'zoom',
    inlineEdit: true,
    focusNeighborhood: true,
    snap: true
  }
)

const emit = defineEmits<{
  stats: [stats: CanvasStats]
  resize: [size: Size]
  /** The selection changed; carries the ids of the selected nodes and edges. */
  selectChange: [ids: readonly string[]]
  hoverChange: [hover: Hover]
  viewportChange: [viewport: Viewport]
  /** The user connected two ports by dragging. The edge is already in the store. */
  connect: [edge: FlowEdge]
  /** The user double-clicked a node or edge. Only with `'edit'` interaction. */
  editRequest: [target: EditTarget]
}>()

const editable = computed(() => props.interaction === 'edit')

/** Context is optional so `<FlowCanvas :store="store" />` works standalone without `provideFlow()`. */
const flow = useFlowOptional()
const messages = computed(() => flow?.messages.value ?? enUS)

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
  if (!editable.value || !props.inlineEdit) return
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
    showResizeHandles: editable.value,
    interactive: props.interaction !== 'none',
    ariaLabel:
      props.ariaLabel ??
      messages.value.canvas.summary(props.store.nodes.size, props.store.edges.size)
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
  fit()
  invalidate()
}

/** Fitted content never grows past 100%: like an image with `max-width: 100%`, it only shrinks. */
const FIT_MAX_ZOOM = 1

/** In `'fit'` mode the canvas owns the viewport, so it follows the content whenever the two drift apart. */
const fit = () => {
  if (props.viewport === 'fit') controller?.fitView(FIT_MAX_ZOOM)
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
  if (!element || !controller || props.interaction === 'none') return
  if (editing.value) commitInlineEditor()
  element.focus({ preventScroll: true })
  element.setPointerCapture(event.pointerId)
  controller.pointerDown(pointerInfo(event, element.getBoundingClientRect()))
}

const onPointerMove = (event: PointerEvent) => {
  const element = surface.value
  if (!element || !controller || props.interaction === 'none') return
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
  if (!element || !controller || props.interaction === 'none') return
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
  if (editing.value || props.interaction === 'none') return
  if (controller?.keyDown(keyInfo(event))) event.preventDefault()
}

const onKeyUp = (event: KeyboardEvent) => {
  if (editing.value || props.interaction === 'none') return
  if (controller?.keyUp(keyInfo(event))) event.preventDefault()
}

const onBlur = () => controller?.cancelGesture()

/* ------------------------------------------------------------------------------------------------
 * Dropping node types from the palette
 * --------------------------------------------------------------------------------------------- */

const pickOutputPort = (store: FlowStore, node: FlowNode): PortDefinition | undefined => {
  const ports = store.nodePorts(node)
  return (
    ports.find((port) => port.id === 'out') ??
    ports.find((port) => port.direction === 'down' || port.direction === 'right') ??
    ports.at(-1)
  )
}

const pickInputPort = (store: FlowStore, node: FlowNode): PortDefinition | undefined => {
  const ports = store.nodePorts(node)
  return (
    ports.find((port) => port.id === 'in') ??
    ports.find((port) => port.direction === 'up' || port.direction === 'left') ??
    ports[0]
  )
}

useNodeDropTarget(surface, {
  canDrop: (type) => editable.value && props.store.nodeTypes.has(type),
  onDragEnter: () => {
    isDragOver.value = true
  },
  onDragLeave: () => {
    isDragOver.value = false
  },
  onDrop: ({ type, clientX, clientY }) => {
    isDragOver.value = false
    if (!editable.value) return
    const element = surface.value
    if (!element) return

    const rect = element.getBoundingClientRect()
    const world = screenToWorld(props.store.viewport, {
      x: clientX - rect.left,
      y: clientY - rect.top
    })

    props.store.transaction(() => {
      const anchor =
        props.store.selection.size === 1
          ? props.store.getNode([...props.store.selection][0] as string)
          : undefined
      const node = props.store.addNodeAt(type, world)
      if (anchor) {
        const sourcePort = pickOutputPort(props.store, anchor)
        const targetPort = pickInputPort(props.store, node)
        if (sourcePort && targetPort) {
          props.store.connect(
            { node: anchor.id, port: sourcePort.id },
            { node: node.id, port: targetPort.id }
          )
        }
      }
      props.store.setSelection([node.id])
    })
  }
})

/* ------------------------------------------------------------------------------------------------
 * Lifecycle
 * --------------------------------------------------------------------------------------------- */

let hostEl: HTMLDivElement | null = null

/** Store changes drive both repainting and the events the host can listen to. */
const onStoreChange = (change: Change) => {
  invalidate()
  switch (change.type) {
    case 'selection':
      emit('selectChange', [...props.store.selection])
      break
    case 'hover':
      emit('hoverChange', props.store.hover)
      break
    case 'viewport':
      emit('viewportChange', { ...props.store.viewport })
      break
    case 'document':
      fit()
      break
    case 'nodes':
      // Re-fit only on structural changes (add/remove/resize), never on pure dragging.
      if (change.structural) fit()
      break
  }
}

const listenForWheel = (enabled: boolean) => {
  if (!hostEl) return
  if (enabled) hostEl.addEventListener('wheel', onWheel, { passive: false })
  else hostEl.removeEventListener('wheel', onWheel)
}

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
        emit('editRequest', editTarget)
        void openInlineEditor(editTarget)
      },
      onConnect: (edge) => emit('connect', edge)
    },
    {
      readonly: !editable.value,
      pan: props.viewport === 'free',
      wheelBehavior: props.wheelBehavior,
      snap: props.snap
    }
  )
  if (flow) flow.controller.value = controller

  unsubscribers.push(props.store.subscribe(onStoreChange))
  unsubscribers.push(
    controller.subscribe(() => {
      cursor.value = controller?.cursor ?? 'default'
    })
  )

  listenForWheel(props.viewport === 'free')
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
  listenForWheel(false)
  window.removeEventListener('resize', measure)
  window.removeEventListener('blur', onBlur)
  document.removeEventListener('visibilitychange', onBlur)
  if (statsTimer !== null) clearTimeout(statsTimer)
  statsTimer = null
  controller = null
  renderer?.dispose()
  renderer = null
  hostEl = null
  if (flow) flow.controller.value = null
}

onMounted(mount)

watch(
  () => props.interaction,
  (interaction) => {
    controller?.setReadonly(interaction !== 'edit')
    if (interaction !== 'edit') editing.value = null
    invalidate()
  }
)

watch(
  () => props.viewport,
  (viewport) => {
    controller?.setPan(viewport === 'free')
    listenForWheel(viewport === 'free')
    fit()
  }
)

watch(
  () => props.wheelBehavior,
  (wheelBehavior) => {
    if (controller) controller.wheelBehavior = wheelBehavior
  }
)

watch(
  () => props.snap,
  (snap) => {
    controller?.setSnap(snap)
  }
)

watch(
  () => props.theme,
  (theme) => {
    if (renderer?.setTheme) {
      renderer.setTheme(theme)
      invalidate()
    } else if (renderer) {
      teardown()
      void nextTick().then(mount)
    }
  }
)

watch(
  () => props.focusNeighborhood,
  () => {
    invalidate()
  }
)

watch(
  () => [props.store, props.backend, props.createRenderer] as const,
  async () => {
    teardown()
    await nextTick()
    mount()
  }
)

onBeforeUnmount(teardown)

const handle: FlowCanvasHandle = {
  fitView: () => controller?.fitView(props.viewport === 'fit' ? FIT_MAX_ZOOM : undefined),
  invalidate,
  getController: () => controller,
  getFrameCount: () => framesDrawn,
  getSize: () => ({ ...size }),
  getLastFrameMs: () => lastFrame?.frameMs ?? 0
}
defineExpose(handle)
</script>

<template>
  <div
    ref="surface"
    class="flow-surface"
    :class="{ 'is-drop-target': isDragOver, 'is-static': interaction === 'none' }"
    :style="{ cursor }"
    :tabindex="interaction === 'none' ? undefined : 0"
    :aria-label="messages.canvas.ariaLabel"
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
$accent: var(--auxer-accent, var(--flow-accent, #18a058));

.flow-surface {
  position: relative;
  width: 100%;
  height: 100%;
  outline: none;
  touch-action: none;
  user-select: none;

  &.is-drop-target {
    box-shadow: inset 0 0 0 2px color-mix(in srgb, $accent 60%, transparent);
  }

  // A static picture must not swallow touch scrolling.
  &.is-static {
    touch-action: auto;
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
  border: 2px solid $accent;
  border-radius: 6px;
  background: var(--auxer-surface, #ffffff);
  color: var(--auxer-text, rgb(0 0 0 / 88%));
  font-size: 13px;
  text-align: center;
  box-shadow: 0 4px 12px rgb(0 0 0 / 16%);
  outline: none;
}
</style>
