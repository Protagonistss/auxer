import type { StateMachineSpec } from '@auxer/flow/state-machine'

/**
 * A requirement's life cycle in the shape a collaboration workbench keeps it: an enum field's values
 * are the states, one of them is initial, and transitions may start from several states at once.
 */
export const REQUIREMENT_SPEC: StateMachineSpec = {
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
    { from: '草稿', to: '待确认', action: '提交确认' },
    { from: '待确认', to: '已确认', action: '确认', roles: ['manager'] },
    {
      from: '待确认',
      to: '草稿',
      action: '驳回修改',
      roles: ['manager'],
      visibleOn: '需求描述不完整'
    },
    {
      from: '已确认',
      to: '开发中',
      action: '开始开发',
      roles: ['developer'],
      visibleOn: '排期已确认'
    },
    { from: '开发中', to: '待测试', action: '提测', roles: ['developer'] },
    { from: '待测试', to: '开发中', action: '打回', roles: ['tester'] },
    { from: ['待测试', '开发中'], to: '已验收', action: '验收通过', roles: ['client', 'manager'] },
    { from: '已验收', to: '开发中', action: '   ' }
  ]
}

export const ROLES = { manager: '项目经理', developer: '开发', tester: '测试', client: '客户' }
