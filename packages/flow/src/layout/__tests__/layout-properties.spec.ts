import { describe, expect, it } from 'vitest'

import { FlowStore, type FlowNode } from '../../core'
import { createWorkflowSample } from '../../testing'
import { applyLayoutResult, extractLayoutGraph } from '../apply'
import { computeLayeredLayout, type LayeredLayoutOptions } from '../layered'
import type { LayoutResult } from '../types'

/**
 * A requirement life cycle with the shapes that stress a layered layout: a feedback loop, a
 * multi-source transition that converges, a second loop further down, and a state nothing reaches.
 */
const buildLifeCycle = (): FlowStore => {
  const store = new FlowStore()
  const state = (id: string, label: string) =>
    store.addNode({ id, type: 'step', label, position: { x: 0, y: 0 } })
  const draft = state('draft', '草稿')
  const review = state('review', '待确认')
  const confirmed = state('confirmed', '已确认')
  const dev = state('dev', '开发中')
  const test = state('test', '待测试')
  const accepted = state('accepted', '已验收')
  state('dropped', '已废弃')
  const transition = (
    from: FlowNode,
    to: FlowNode,
    label: string,
    lines?: string[],
    group?: string
  ) =>
    store.addEdge({
      source: { node: from.id, port: 'out' },
      target: { node: to.id, port: 'in' },
      label,
      labelLines: lines,
      groupId: group
    })
  transition(draft, review, '提交')
  transition(review, confirmed, '确认', ['项目经理'])
  transition(review, draft, '驳回', ['项目经理'])
  transition(confirmed, dev, '开始开发', ['排期已确认'])
  transition(dev, test, '提测')
  transition(test, accepted, '验收通过', ['客户、项目经理'], 'accept')
  transition(dev, accepted, '验收通过', ['客户、项目经理'], 'accept')
  transition(accepted, dev, '重开')
  return store
}

const buildStore = (sample: 'workflow' | 'life cycle'): FlowStore => {
  if (sample === 'life cycle') return buildLifeCycle()
  const store = new FlowStore()
  store.load(createWorkflowSample('orthogonal'))
  return store
}

/** Maps compare by reference, so a result is turned into plain data before comparing. */
const plain = (result: LayoutResult) => ({
  direction: result.direction,
  bounds: result.bounds,
  positions: [...result.positions].map(([id, point]) => [id, point]),
  waypoints: [...result.waypoints].map(([id, points]) => [id, points]),
  junctions: [...result.junctions].map(([id, point]) => [id, point]),
  feedbackEdges: [...result.feedbackEdges],
  unreachable: result.unreachable
})

const rectOf = (node: FlowNode) => ({
  x: node.position.x,
  y: node.position.y,
  width: node.width,
  height: node.height
})
const intersects = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y

describe.each(['workflow', 'life cycle'] as const)('layered layout of a %s', (sample) => {
  describe.each(['LR', 'TB'] as const)('laid out %s', (direction) => {
    const options: LayeredLayoutOptions = { direction }

    it('is the same every time', () => {
      const graph = extractLayoutGraph(buildStore(sample))
      expect(plain(computeLayeredLayout(graph, options))).toEqual(
        plain(computeLayeredLayout(graph, options))
      )
    })

    it('never overlaps two nodes', () => {
      const store = buildStore(sample)
      applyLayoutResult(store, computeLayeredLayout(extractLayoutGraph(store), options), {
        recordHistory: false
      })
      const nodes = [...store.nodes.values()]
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i] as FlowNode
          const b = nodes[j] as FlowNode
          expect([a.id, b.id, intersects(rectOf(a), rectOf(b))]).toEqual([a.id, b.id, false])
        }
      }
    })

    it('keeps every node and every waypoint inside its bounds', () => {
      const store = buildStore(sample)
      const result = computeLayeredLayout(extractLayoutGraph(store), options)
      applyLayoutResult(store, result, { recordHistory: false })
      const { width, height } = result.bounds
      for (const node of store.nodes.values()) {
        expect(node.position.x).toBeGreaterThanOrEqual(0)
        expect(node.position.y).toBeGreaterThanOrEqual(0)
        expect(node.position.x + node.width).toBeLessThanOrEqual(width + 1e-6)
        expect(node.position.y + node.height).toBeLessThanOrEqual(height + 1e-6)
      }
      for (const points of result.waypoints.values()) {
        for (const point of points) {
          expect(point.x).toBeGreaterThanOrEqual(0)
          expect(point.y).toBeGreaterThanOrEqual(0)
          expect(point.x).toBeLessThanOrEqual(width + 1e-6)
          expect(point.y).toBeLessThanOrEqual(height + 1e-6)
        }
      }
    })
  })
})
