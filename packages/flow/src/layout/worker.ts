/* oxlint-disable unicorn/require-post-message-target-origin -- DedicatedWorkerGlobalScope/Worker.postMessage takes transferables, not targetOrigin */
import type { Point, Size } from '../core'
import { computeLayeredLayout, type LayeredLayoutOptions } from './layered'
import type { CorridorSide, LayoutDirection, LayoutGraph, LayoutResult } from './types'

export interface LayoutWorkerRequest {
  id: number
  graph: LayoutGraph
  options?: LayeredLayoutOptions
}

export interface SerializedLayoutResult {
  direction: LayoutDirection
  positions: Array<[string, Point]>
  waypoints: Array<[string, Point[]]>
  junctions: Array<[string, Point]>
  feedbackEdges: string[]
  skipEdges: string[]
  corridorSides: Array<[string, CorridorSide]>
  unreachable: string[]
  bounds: Size
}

export interface LayoutWorkerResponse {
  id: number
  result?: SerializedLayoutResult
  error?: string
}

export const serializeLayoutResult = (result: LayoutResult): SerializedLayoutResult => ({
  direction: result.direction,
  positions: [...result.positions.entries()],
  waypoints: [...result.waypoints.entries()],
  junctions: [...result.junctions.entries()],
  feedbackEdges: [...result.feedbackEdges],
  skipEdges: [...result.skipEdges],
  corridorSides: [...result.corridorSides.entries()],
  unreachable: [...result.unreachable],
  bounds: { ...result.bounds }
})

export const deserializeLayoutResult = (data: SerializedLayoutResult): LayoutResult => ({
  direction: data.direction,
  positions: new Map(data.positions),
  waypoints: new Map(data.waypoints),
  junctions: new Map(data.junctions),
  feedbackEdges: new Set(data.feedbackEdges),
  skipEdges: new Set(data.skipEdges ?? []),
  corridorSides: new Map(data.corridorSides ?? []),
  unreachable: [...data.unreachable],
  bounds: { ...data.bounds }
})

export interface LayoutWorkerClient {
  run(graph: LayoutGraph, options?: LayeredLayoutOptions): Promise<LayoutResult>
  dispose(): void
}

/**
 * Bind a message handler inside a dedicated Web Worker script:
 * ```ts
 * import { attachLayoutWorkerHandler } from '@auxer/flow'
 * attachLayoutWorkerHandler(self)
 * ```
 */
export const attachLayoutWorkerHandler = (scope: {
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<LayoutWorkerRequest>) => void
  ): void
  postMessage(message: LayoutWorkerResponse): void
}): void => {
  scope.addEventListener('message', (event) => {
    const { id, graph, options } = event.data
    try {
      const result = computeLayeredLayout(graph, options)
      scope.postMessage({ id, result: serializeLayoutResult(result) })
    } catch (error) {
      scope.postMessage({
        id,
        error: error instanceof Error ? error.message : String(error)
      })
    }
  })
}

/**
 * Wrap any standard `Worker` instance into a typed async layout runner with request correlation.
 * When `createWorker` is omitted (e.g. in SSR or Node tests), executes asynchronously on a
 * microtask using the same Promise contract.
 */
export const createLayoutWorker = (createWorker?: () => Worker): LayoutWorkerClient => {
  if (!createWorker || typeof Worker === 'undefined') {
    return {
      run: (graph, options) => Promise.resolve(computeLayeredLayout(graph, options)),
      dispose: () => {}
    }
  }

  const worker = createWorker()
  let nextId = 0
  const pending = new Map<
    number,
    { resolve: (result: LayoutResult) => void; reject: (reason: Error) => void }
  >()

  worker.addEventListener('message', (event: MessageEvent<LayoutWorkerResponse>) => {
    const { id, result, error } = event.data
    const entry = pending.get(id)
    if (!entry) return
    pending.delete(id)
    if (error || !result) entry.reject(new Error(error ?? 'Layout worker returned empty result'))
    else entry.resolve(deserializeLayoutResult(result))
  })

  worker.addEventListener('error', (event) => {
    const err = new Error(event.message || 'Layout worker error')
    for (const entry of pending.values()) entry.reject(err)
    pending.clear()
  })

  return {
    run(graph, options) {
      return new Promise<LayoutResult>((resolve, reject) => {
        const id = ++nextId
        pending.set(id, { resolve, reject })
        const request: LayoutWorkerRequest = { id, graph, options }
        worker.postMessage(request)
      })
    },
    dispose() {
      worker.terminate()
      for (const entry of pending.values()) entry.reject(new Error('Layout worker disposed'))
      pending.clear()
    }
  }
}
