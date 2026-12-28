import { describe, expect, it } from 'vitest'

import { FlowStore } from '../../core'
import { createStateMachine, applyStateMachine, type StateMachineSpec } from '../state-machine'

/** A requirement's life cycle in the shape a workbench keeps it: states, the initial one, transitions. */
const SPEC: StateMachineSpec = {
  states: [
    '草稿',
    '待确认',
    '已确认',
    '开发中',
    '待测试',
    '已验收',
    { value: 'dropped', label: '已废弃' }
  ],
  initial: '草稿',
  transitions: [
    { from: '草稿', to: '待确认', action: '提交' },
    { from: '待确认', to: '已确认', action: '确认', roles: ['manager'] },
    { from: '待确认', to: '草稿', action: '驳回', roles: ['manager'] },
    { from: '已确认', to: '开发中', action: '开始开发', visibleOn: '排期已确认' },
    { from: '开发中', to: '待测试', action: '提测' },
    {
      from: ['待测试', '已确认'],
      to: '已验收',
      action: '验收通过',
      roles: ['client', 'manager'],
      label: '验收'
    },
    { from: '已验收', to: '开发中', action: '   ' }
  ]
}
const ROLES = { manager: '项目经理', client: '客户' }

describe('createStateMachine', () => {
  it('turns states into nodes and transitions into edges, labelled the way a workbench shows them', () => {
    const { store } = createStateMachine(SPEC, { roles: ROLES })

    expect([...store.nodes.keys()]).toEqual([
      '草稿',
      '待确认',
      '已确认',
      '开发中',
      '待测试',
      '已验收',
      'dropped'
    ])
    expect(store.getNode('dropped')?.label).toBe('已废弃')
    expect(store.getNode('dropped')?.height).toBe(36)
    // Nodes are sized to their label: short names get the minimum width, long ones grow up to a cap.
    expect(store.getNode('草稿')?.width).toBe(96)
    const { store: wide } = createStateMachine({
      states: [{ value: 'long', label: '等待客户确认需求变更并同步到所有相关方' }],
      initial: 'long',
      transitions: []
    })
    expect(wide.getNode('long')?.width).toBe(240)
    // Eight edges: the multi-source transition counts once per start state.
    expect(store.edges.size).toBe(8)

    // Roles resolve to names and share one line; the guard gets a line of its own.
    expect(store.getEdge('transition-1-0')).toMatchObject({
      label: '确认',
      labelLines: ['项目经理']
    })
    expect(store.getEdge('transition-3-0')).toMatchObject({
      label: '开始开发',
      labelLines: ['排期已确认']
    })
    // A display label replaces the action, and branches of one transition share a group.
    expect(store.getEdge('transition-5-0')).toMatchObject({
      label: '验收',
      labelLines: ['客户, 项目经理'],
      groupId: 'transition-5'
    })
    const customSep = createStateMachine(SPEC, { roles: ROLES, roleSeparator: '、' })
    expect(customSep.store.getEdge('transition-5-0')?.labelLines).toEqual(['客户、项目经理'])
    expect(store.getEdge('transition-5-1')?.groupId).toBe('transition-5')
    // A blank action marks the transition as invalid instead of vanishing.
    expect(store.getEdge('transition-6-0')).toMatchObject({ accent: 'danger', label: undefined })
  })

  it('lays the machine out and marks the initial and the unreachable states', () => {
    const { store, layout, unreachable } = createStateMachine(SPEC)

    expect(layout.direction).toBe('LR')
    expect(
      new Set([...store.nodes.values()].map((node) => `${node.position.x},${node.position.y}`)).size
    ).toBe(7)
    expect(unreachable).toEqual(['dropped'])
    expect(store.getNode('草稿')?.appearance).toEqual({ accent: 'primary', badge: 'Initial' })
    expect(store.getNode('dropped')?.appearance).toEqual({
      stroke: 'dashed',
      accent: 'warning',
      badge: 'Unreachable'
    })
    expect(store.getNode('待确认')?.appearance).toBeUndefined()
    // A derived diagram has nothing to undo.
    expect(store.canUndo).toBe(false)

    const custom = createStateMachine(SPEC, { badges: { initial: '', unreachable: 'orphan' } })
    expect(custom.store.getNode('草稿')?.appearance).toEqual({ accent: 'primary', badge: '' })
    expect(custom.store.getNode('dropped')?.appearance?.badge).toBe('orphan')
  })

  it('sends forward edges through in/out and feedback loops through the back ports along the layout lanes', () => {
    const { store, nodeType } = createStateMachine(SPEC)

    expect(nodeType.ports).toEqual([
      { id: 'in', x: 0, y: 0.5, direction: 'left' },
      { id: 'out', x: 1, y: 0.5, direction: 'right' },
      { id: 'back', x: 0.5, y: 1, direction: 'down' },
      { id: 'alt', x: 0.5, y: 0, direction: 'up' }
    ])
    expect(store.getEdge('transition-0-0')).toMatchObject({
      source: { node: '草稿', port: 'out' },
      target: { node: '待确认', port: 'in' },
      router: 'bezier'
    })
    // 驳回 goes back from 待确认 to 草稿, and the blank-action one from 已验收 back to 开发中.
    for (const id of ['transition-2-0', 'transition-6-0']) {
      const edge = store.getEdge(id)
      expect(edge?.source.port).toBe('back')
      expect(edge?.target.port).toBe('back')
      expect(edge?.router).toBe('orthogonal')
      expect(edge?.waypoints?.length ?? 0).toBeGreaterThan(0)
    }
  })

  it('switches to TB once the LR layout would have to shrink below 85% to fit', () => {
    const narrow = createStateMachine(SPEC, { containerWidth: 200 })
    expect(narrow.layout.direction).toBe('TB')
    expect(narrow.nodeType.ports).toEqual([
      { id: 'in', x: 0.5, y: 0, direction: 'up' },
      { id: 'out', x: 0.5, y: 1, direction: 'down' },
      { id: 'back', x: 1, y: 0.5, direction: 'right' },
      { id: 'alt', x: 0, y: 0.5, direction: 'left' }
    ])
    // Per-node ports follow TB without mutating the registry's default definition.
    expect(narrow.store.getNode('草稿')?.ports).toEqual(narrow.nodeType.ports)

    expect(createStateMachine(SPEC, { containerWidth: 5000 }).layout.direction).toBe('LR')
    expect(createStateMachine(SPEC, { direction: 'TB' }).layout.direction).toBe('TB')
  })

  it('replaces the contents of an existing store and registers the state type next to its own node types', () => {
    const store = new FlowStore()
    store.addNodeAt('step', { x: 0, y: 0 })

    const model = applyStateMachine(store, SPEC, { roles: ROLES })

    expect(model.store).toBe(store)
    expect(store.nodes.size).toBe(7)
    expect(store.getNode('step')).toBeUndefined()
    expect(store.nodeTypes.get('state')?.label).toBe('State')
    expect(store.nodeTypes.get('step')).toBeDefined()
  })

  it('refuses malformed specs and points at the offending entry', () => {
    expect(() => createStateMachine({ ...SPEC, initial: 'nope' })).toThrow(
      /initial state "nope" is not one of the states/
    )
    expect(() =>
      createStateMachine({ ...SPEC, transitions: [{ from: '草稿', to: 'nope', action: 'x' }] })
    ).toThrow(/transitions\[0\] references the unknown state "nope"/)
    expect(() =>
      createStateMachine({
        ...SPEC,
        transitions: [{ from: ['草稿', 'ghost'], to: '待确认', action: 'x' }]
      })
    ).toThrow(/transitions\[0\] references the unknown state "ghost"/)
    expect(() => createStateMachine({ ...SPEC, states: ['草稿', '草稿'] })).toThrow(/listed twice/)
  })
})
