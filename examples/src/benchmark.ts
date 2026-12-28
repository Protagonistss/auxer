import {
  screenToWorld,
  visibleWorldRect,
  worldToScreen,
  type FlowController,
  type FlowNode,
  type FlowStore,
  type PointerInfo,
  type Size
} from '@auxer/flow'

export interface PhaseResult {
  frames: number
  /** Average time between two animation frames, i.e. the frame time the user experiences. */
  avgFrameMs: number
  /** 95th percentile of the frame time. */
  p95FrameMs: number
  fps: number
  /** Average CPU time spent in the renderer per frame. */
  avgRenderMs: number
  /** 95th percentile of the renderer CPU time. */
  p95RenderMs: number
}

export interface BenchResult {
  nodes: number
  edges: number
  /** Nodes inside the viewport while the benchmark ran. */
  visibleNodes: number
  canvas: Size
  dpr: number
  phases: Record<string, PhaseResult>
  /** Frames the canvas drew during one idle second. Zero is the goal. */
  idleFrames: number
}

export interface BenchmarkTarget {
  controller: FlowController
  store: FlowStore
  canvas: Size
  frameCount: () => number
  lastFrameMs: () => number
}

const percentile = (values: readonly number[], ratio: number): number => {
  if (values.length === 0) return 0
  const sorted = values.toSorted((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * ratio))]
}

const average = (values: readonly number[]): number =>
  values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length

const pointer = (x: number, y: number, shiftKey = false): PointerInfo => ({
  x,
  y,
  button: 0,
  buttons: 1,
  shiftKey,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  pointerId: 1
})

/** Drive a gesture for several frames, timing the animation frames and the renderer. */
const drive = async (
  target: BenchmarkTarget,
  frames: number,
  step: (frame: number, controller: FlowController) => void
): Promise<PhaseResult> => {
  const deltas: number[] = []
  const renderTimes: number[] = []
  await new Promise<void>((resolve) => {
    let last = 0
    const tick = (now: number) => {
      if (last > 0) deltas.push(now - last)
      last = now
      if (deltas.length >= frames) {
        resolve()
        return
      }
      renderTimes.push(target.lastFrameMs())
      step(deltas.length, target.controller)
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  renderTimes.shift()
  const avgFrameMs = average(deltas)
  return {
    frames: deltas.length,
    avgFrameMs,
    p95FrameMs: percentile(deltas, 0.95),
    fps: avgFrameMs > 0 ? 1000 / avgFrameMs : 0,
    avgRenderMs: average(renderTimes),
    p95RenderMs: percentile(renderTimes, 0.95)
  }
}

const center = (node: FlowNode) => ({
  x: node.position.x + node.width / 2,
  y: node.position.y + node.height / 2
})

/** The node whose center is closest to a world point. */
const nearestNode = (store: FlowStore, world: { x: number; y: number }): FlowNode | undefined => {
  let best: FlowNode | undefined
  let bestDistance = Infinity
  for (const node of store.nodes.values()) {
    const distance = Math.hypot(center(node).x - world.x, center(node).y - world.y)
    if (distance < bestDistance) {
      best = node
      bestDistance = distance
    }
  }
  return best
}

/** `?bench=1`: replay fixed gestures and report how long each frame took. Deterministic, so runs compare. */
export const runBenchmark = async (target: BenchmarkTarget): Promise<BenchResult> => {
  const { store, canvas } = target
  const { width, height } = canvas
  const middle = { x: width / 2, y: height / 2 }
  const before = store.toDocument()
  const phases: Record<string, PhaseResult> = {}

  // Pan along a Lissajous curve with the background dragged.
  phases.pan = await drive(target, 240, (frame, input) => {
    const angle = (frame / 240) * Math.PI * 4
    const event = pointer(
      middle.x + Math.sin(angle) * width * 0.25,
      middle.y + Math.cos(angle) * height * 0.2
    )
    if (frame === 0) input.pointerDown(event)
    input.pointerMove(event)
    if (frame === 239) input.pointerUp()
  })

  // Zoom in and out around the middle with trackpad-like wheel events.
  phases.zoom = await drive(target, 240, (frame, input) => {
    input.wheel({
      x: middle.x,
      y: middle.y,
      deltaX: 0,
      deltaY: frame % 2 === 0 ? -40 : 40,
      deltaMode: 0,
      ctrlKey: true
    })
  })

  // Drag a node around in a circle.
  const dragged = nearestNode(store, screenToWorld(store.viewport, middle))
  if (dragged) {
    const start = worldToScreen(store.viewport, center(dragged))
    phases.drag = await drive(target, 120, (frame, input) => {
      const angle = (frame / 120) * Math.PI * 2
      const event = pointer(start.x + Math.cos(angle) * 120, start.y + Math.sin(angle) * 120)
      if (frame === 0) input.pointerDown(event)
      input.pointerMove(event)
      if (frame === 119) input.pointerUp()
    })
  }

  // Rubber-band over most of the view.
  phases.marquee = await drive(target, 120, (frame, input) => {
    const progress = frame / 119
    const event = pointer(width * (0.1 + progress * 0.8), height * (0.1 + progress * 0.8), true)
    if (frame === 0) input.pointerDown(event)
    input.pointerMove(event)
    if (frame === 119) input.pointerUp()
  })

  // Idle: nothing changes, so nothing should be drawn.
  store.clearSelection()
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  )
  const framesBefore = target.frameCount()
  await new Promise<void>((resolve) => setTimeout(resolve, 1100))
  const idleFrames = target.frameCount() - framesBefore

  store.load(before)
  return {
    nodes: store.nodes.size,
    edges: store.edges.size,
    visibleNodes: store.queryNodes(visibleWorldRect(store.viewport, canvas)).length,
    canvas,
    dpr: window.devicePixelRatio,
    phases,
    idleFrames
  }
}
