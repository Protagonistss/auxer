import { describe, expect, it } from 'vitest'

import { FlowStore, type FlowNode, type Point, type Rect } from '../../core'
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

/**
 * Multi-stage approval workflow with cross-rank rejections (`初审驳回`, `终审驳回`) and two
 * feedback loops (`撤回`, `修改重提`) that meet at the same intermediate stage.
 */
const buildApprovalFlow = (): FlowStore => {
  const store = new FlowStore()
  const state = (id: string, label: string, width = 160) =>
    store.addNode({ id, type: 'step', label, position: { x: 0, y: 0 }, width, height: 36 })
  const submit = state('submit', '待提交', 110)
  const first = state('first', '待党群科长初审', 150)
  const second = state('second', '待基层工会主席终审', 176)
  const office = state('office', '待公司工会办公室审核', 190)
  const approved = state('approved', '已通过', 110)
  const rejected = state('rejected', '已驳回', 110)

  const wire = (from: FlowNode, to: FlowNode, label: string, role: string) =>
    store.addEdge({
      source: { node: from.id, port: 'out' },
      target: { node: to.id, port: 'in' },
      router: 'orthogonal',
      label,
      labelLines: [role]
    })

  wire(submit, first, '提交申请', '子工会管理员')
  wire(first, second, '初审通过', '党群科长')
  wire(first, submit, '撤回', '子工会管理员')
  wire(first, rejected, '初审驳回', '党群科长')
  wire(second, office, '终审通过', '基层工会主席')
  wire(second, rejected, '终审驳回', '基层工会主席')
  wire(office, approved, '公司审核通过', '公司工会办公室')
  wire(office, rejected, '公司审核驳回', '公司工会办公室')
  wire(rejected, first, '修改重提', '子工会管理员')
  return store
}

const buildStore = (sample: 'workflow' | 'life cycle' | 'approval'): FlowStore => {
  if (sample === 'life cycle') return buildLifeCycle()
  if (sample === 'approval') return buildApprovalFlow()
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
  skipEdges: [...result.skipEdges],
  corridorSides: [...result.corridorSides],
  unreachable: result.unreachable
})

const rectOf = (node: FlowNode): Rect => ({
  x: node.position.x,
  y: node.position.y,
  width: node.width,
  height: node.height
})
const intersects = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y

/** Liang-Barsky segment vs interior of a rectangle (shrunk by `inset` to ignore boundary touch). */
const segmentPiercesRect = (a: Point, b: Point, box: Rect, inset = 2): boolean => {
  const minX = box.x + inset
  const maxX = box.x + box.width - inset
  const minY = box.y + inset
  const maxY = box.y + box.height - inset
  if (minX >= maxX || minY >= maxY) return false

  let t0 = 0
  let t1 = 1
  const dx = b.x - a.x
  const dy = b.y - a.y
  const checks: Array<[number, number]> = [
    [-dx, a.x - minX],
    [dx, maxX - a.x],
    [-dy, a.y - minY],
    [dy, maxY - a.y]
  ]
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false
    } else {
      const r = q / p
      if (p < 0) {
        if (r > t1) return false
        if (r > t0) t0 = r
      } else {
        if (r < t0) return false
        if (r < t1) t1 = r
      }
    }
  }
  return t0 < t1
}

describe.each(['workflow', 'life cycle', 'approval'] as const)(
  'layered layout of a %s',
  (sample) => {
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

      it('routes corridor edges without piercing intermediate nodes or merging overlapping tracks', () => {
        const store = buildStore(sample)
        const result = computeLayeredLayout(extractLayoutGraph(store), options)
        applyLayoutResult(store, result, { recordHistory: false })
        const isLR = direction === 'LR'

        // 1. Waypoint segments of every routed edge must never pierce any unrelated node box.
        for (const [edgeId, pts] of result.waypoints) {
          const edge = store.getEdge(edgeId)
          if (!edge || pts.length < 2) continue
          for (let i = 0; i < pts.length - 1; i++) {
            const a = pts[i] as Point
            const b = pts[i + 1] as Point
            for (const node of store.nodes.values()) {
              if (node.id === edge.source.node || node.id === edge.target.node) continue
              expect([edgeId, node.id, segmentPiercesRect(a, b, rectOf(node))]).toEqual([
                edgeId,
                node.id,
                false
              ])
            }
          }
        }

        // 2. Single corridor edges on the same lane track must never overlap or touch along the main axis.
        const corridorRuns: Array<{ id: string; track: number; start: number; end: number }> = []
        for (const [edgeId] of result.corridorSides) {
          if (result.junctions.has(edgeId)) continue
          const pts = result.waypoints.get(edgeId)
          if (!pts || pts.length < 2) continue
          // Find the main corridor run segment (parallel to primary axis).
          for (let i = 0; i < pts.length - 1; i++) {
            const a = pts[i] as Point
            const b = pts[i + 1] as Point
            const aligned = isLR ? Math.abs(a.y - b.y) < 1 : Math.abs(a.x - b.x) < 1
            if (!aligned) continue
            const start = isLR ? Math.min(a.x, b.x) : Math.min(a.y, b.y)
            const end = isLR ? Math.max(a.x, b.x) : Math.max(a.y, b.y)
            if (end - start < 1) continue
            corridorRuns.push({ id: edgeId, track: isLR ? a.y : a.x, start, end })
          }
        }

        for (let i = 0; i < corridorRuns.length; i++) {
          for (let j = i + 1; j < corridorRuns.length; j++) {
            const a = corridorRuns[i]!
            const b = corridorRuns[j]!
            if (Math.abs(a.track - b.track) > 1) continue
            const overlaps = a.start < b.end + 8 && a.end + 8 > b.start
            expect([a.id, b.id, overlaps]).toEqual([a.id, b.id, false])
          }
        }
      })
    })
  }
)
