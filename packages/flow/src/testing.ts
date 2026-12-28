import { createId } from './id'
import { defaultNodeTypes } from './node-types'
import type { EdgeRouter, FlowDocument, FlowEdge, FlowNode } from './types'

export type RandomFlowTopology = 'local' | 'random'

export interface RandomFlowOptions {
  /** Rows of the diagram. The first row holds the starts, the last the ends. */
  layers?: number
  /** Nodes per row. */
  columns?: number
  seed?: number
  /** Chance that a node is wired to one node of the next row. */
  connectProbability?: number
  /**
   * `'local'` wires mostly to nearby columns in the next row (realistic structured flows) with a
   * small share of cross-lane jumps; `'random'` wires across the full row width (worst-case hairball).
   */
  topology?: RandomFlowTopology
  router?: EdgeRouter
}

/** Small deterministic PRNG, so a benchmark always shows the very same diagram. */
const mulberry32 = (seed: number): (() => number) => {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const SIZES = new Map(defaultNodeTypes.map((definition) => [definition.type, definition]))

/** A layered diagram with `layers * columns` nodes, laid out on a jittered grid. */
export const createRandomFlow = ({
  layers = 100,
  columns = 100,
  seed = 7,
  connectProbability = 0.5,
  topology = 'local',
  router = 'bezier'
}: RandomFlowOptions = {}): FlowDocument => {
  const random = mulberry32(seed)
  const pitchX = 220
  const pitchY = 140

  const nodes: FlowNode[] = []
  const grid: string[][] = []
  for (let layer = 0; layer < layers; layer++) {
    const row: string[] = []
    for (let column = 0; column < columns; column++) {
      const type =
        layer === 0 ? 'start' : layer === layers - 1 ? 'end' : random() < 0.15 ? 'decision' : 'step'
      const definition = SIZES.get(type) as { width: number; height: number; label: string }
      const id = createId('n')
      row.push(id)
      nodes.push({
        id,
        type,
        label: `${definition.label} ${layer + 1}-${column + 1}`,
        position: { x: column * pitchX + random() * 40, y: layer * pitchY + random() * 30 },
        width: definition.width,
        height: definition.height
      })
    }
    grid.push(row)
  }

  const edges: FlowEdge[] = []
  for (let layer = 0; layer < layers - 1; layer++) {
    const row = grid[layer] as string[]
    const nextRow = grid[layer + 1] as string[]
    for (let column = 0; column < row.length; column++) {
      const id = row[column] as string
      if (random() >= connectProbability) continue

      let targetCol: number
      if (topology === 'random' || random() < 0.06) {
        targetCol = Math.floor(random() * nextRow.length)
      } else {
        // Connect mostly within ±2 columns so flows stay readable instead of forming a hairball.
        const delta = Math.floor(random() * 5) - 2
        targetCol = Math.max(0, Math.min(nextRow.length - 1, column + delta))
      }

      edges.push({
        id: createId('e'),
        source: { node: id, port: 'out' },
        target: { node: nextRow[targetCol] as string, port: 'in' },
        router
      })
    }
  }

  return { version: 1, nodes, edges, viewport: { x: 0, y: 0, zoom: 0.5 } }
}

/** A realistic multi-branch workflow with labels and feedback loops (ideal for inspecting edge routing). */
export const createWorkflowSample = (router: EdgeRouter = 'orthogonal'): FlowDocument => {
  const step = SIZES.get('step') as { width: number; height: number }
  const decision = SIZES.get('decision') as { width: number; height: number }
  const start = SIZES.get('start') as { width: number; height: number }
  const end = SIZES.get('end') as { width: number; height: number }

  const nodes: FlowNode[] = [
    { id: 'n_draft', type: 'start', label: '需求草稿', position: { x: 340, y: 40 }, ...start },
    { id: 'n_triage', type: 'step', label: '产品评审', position: { x: 320, y: 160 }, ...step },
    {
      id: 'n_gate',
      type: 'decision',
      label: '方案评估',
      position: { x: 325, y: 300 },
      ...decision
    },
    { id: 'n_design', type: 'step', label: '架构设计', position: { x: 100, y: 460 }, ...step },
    { id: 'n_dev', type: 'step', label: '研发实现', position: { x: 320, y: 460 }, ...step },
    { id: 'n_doc', type: 'step', label: '规格同步', position: { x: 540, y: 460 }, ...step },
    { id: 'n_qa', type: 'step', label: '集成测试', position: { x: 320, y: 610 }, ...step },
    {
      id: 'n_verify',
      type: 'decision',
      label: '验收通过?',
      position: { x: 325, y: 740 },
      ...decision
    },
    { id: 'n_release', type: 'step', label: '灰度发布', position: { x: 320, y: 890 }, ...step },
    { id: 'n_done', type: 'end', label: '已上线', position: { x: 340, y: 1020 }, ...end }
  ]

  const edges: FlowEdge[] = [
    {
      id: 'e1',
      source: { node: 'n_draft', port: 'out' },
      target: { node: 'n_triage', port: 'in' },
      router,
      label: '提交评审',
      labelLines: ['产品经理']
    },
    {
      id: 'e2',
      source: { node: 'n_triage', port: 'out' },
      target: { node: 'n_gate', port: 'in' },
      router,
      label: '进入评估'
    },
    {
      id: 'e3',
      source: { node: 'n_gate', port: 'out' },
      target: { node: 'n_design', port: 'in' },
      router,
      label: '需设计'
    },
    {
      id: 'e4',
      source: { node: 'n_gate', port: 'out' },
      target: { node: 'n_dev', port: 'in' },
      router,
      label: '直接开发'
    },
    {
      id: 'e5',
      source: { node: 'n_gate', port: 'out' },
      target: { node: 'n_doc', port: 'in' },
      router,
      label: '补齐文档'
    },
    {
      id: 'e6',
      source: { node: 'n_design', port: 'out' },
      target: { node: 'n_qa', port: 'in' },
      router
    },
    {
      id: 'e7',
      source: { node: 'n_dev', port: 'out' },
      target: { node: 'n_qa', port: 'in' },
      router,
      label: '提测',
      labelLines: ['研发工程师']
    },
    {
      id: 'e8',
      source: { node: 'n_doc', port: 'out' },
      target: { node: 'n_qa', port: 'in' },
      router
    },
    {
      id: 'e9',
      source: { node: 'n_qa', port: 'out' },
      target: { node: 'n_verify', port: 'in' },
      router
    },
    {
      id: 'e10',
      source: { node: 'n_verify', port: 'out' },
      target: { node: 'n_release', port: 'in' },
      router,
      label: '通过',
      labelLines: ['QA / PM']
    },
    {
      id: 'e11',
      source: { node: 'n_verify', port: 'alt' },
      target: { node: 'n_dev', port: 'in' },
      router,
      label: '打回修复',
      labelLines: ['存在阻塞缺陷'],
      waypoints: [
        { x: 760, y: 780 },
        { x: 760, y: 420 },
        { x: 400, y: 420 }
      ]
    },
    {
      id: 'e12',
      source: { node: 'n_release', port: 'out' },
      target: { node: 'n_done', port: 'in' },
      router,
      label: '全量发布'
    }
  ]

  return { version: 1, nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } }
}
