<script setup lang="ts">
import { FlowStore } from '@auxer/flow'
import { FlowCanvas, type FlowCanvasHandle, type RenderBackend } from '@auxer/flow-vue'
import { layoutStore } from '@auxer/flow/layout'
import { applyStateMachine, type StateMachineSpec } from '@auxer/flow/state-machine'
import { createWorkflowSample } from '@auxer/flow/testing'
import { nextTick, onMounted, ref, useTemplateRef } from 'vue'

type SampleKind = 'workflow' | 'state-machine'

const STATE_SPEC: StateMachineSpec = {
  states: [
    '草稿',
    '待评审',
    '已确认',
    '开发中',
    '待验收',
    '已上线',
    { value: 'closed', label: '已废弃' }
  ],
  initial: '草稿',
  transitions: [
    { from: '草稿', to: '待评审', action: '提交' },
    { from: '待评审', to: '已确认', action: '通过', roles: ['pm'] },
    { from: '待评审', to: '草稿', action: '退回修改', roles: ['pm'] },
    { from: '已确认', to: '开发中', action: '排期开发', visibleOn: '资源就绪' },
    { from: '开发中', to: '待验收', action: '提测', roles: ['dev'] },
    { from: ['待验收', '开发中'], to: '已上线', action: '验收发布', roles: ['qa', 'pm'] },
    { from: '已上线', to: '开发中', action: '   ' }
  ]
}

const store = new FlowStore()
const canvas = useTemplateRef<FlowCanvasHandle>('canvas')
const sample = ref<SampleKind>('state-machine')
const backend = ref<RenderBackend>('svg')

const loadSample = async (kind: SampleKind) => {
  sample.value = kind
  if (kind === 'state-machine') {
    applyStateMachine(store, STATE_SPEC, {
      roles: { pm: '产品', dev: '研发', qa: '测试' },
      roleSeparator: '、',
      stateTypeLabel: '状态',
      badges: { initial: '初始', unreachable: '不可达' },
      containerWidth: 880
    })
  } else {
    store.load(createWorkflowSample('orthogonal'))
    layoutStore(store, { recordHistory: false, options: { direction: 'LR' } })
  }
  await nextTick()
  canvas.value?.fitView()
}

const relayout = () => {
  layoutStore(store, { options: { direction: sample.value === 'state-machine' ? 'LR' : 'TB' } })
  canvas.value?.fitView()
}

onMounted(() => {
  void loadSample('state-machine')
})
</script>

<template>
  <section class="auxer-demo">
    <header class="auxer-demo__bar">
      <div class="auxer-demo__group">
        <button
          type="button"
          class="auxer-demo__btn"
          :class="{ 'is-active': sample === 'state-machine' }"
          @click="loadSample('state-machine')"
        >
          状态机示例
        </button>
        <button
          type="button"
          class="auxer-demo__btn"
          :class="{ 'is-active': sample === 'workflow' }"
          @click="loadSample('workflow')"
        >
          工作流示例
        </button>
      </div>

      <div class="auxer-demo__group">
        <button
          type="button"
          class="auxer-demo__btn"
          :class="{ 'is-active': backend === 'svg' }"
          @click="backend = 'svg'"
        >
          SVG
        </button>
        <button
          type="button"
          class="auxer-demo__btn"
          :class="{ 'is-active': backend === 'canvas' }"
          @click="backend = 'canvas'"
        >
          Canvas 2D
        </button>
        <button type="button" class="auxer-demo__btn" @click="relayout">重新排版</button>
        <button type="button" class="auxer-demo__btn" @click="canvas?.fitView()">适配视图</button>
      </div>
    </header>

    <div class="auxer-demo__stage">
      <FlowCanvas
        ref="canvas"
        :store="store"
        :backend="backend"
        interaction="edit"
        viewport="free"
        wheel-behavior="auto"
      />
    </div>

    <footer class="auxer-demo__foot">
      支持直接拖动节点、从端口拉线、双击改名、Shift 框选、Ctrl+Z 撤销与缩放查看
    </footer>
  </section>
</template>

<style scoped lang="scss">
.auxer-demo {
  max-width: 1152px;
  margin: 24px auto 48px;
  overflow: hidden;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
}

.auxer-demo__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
}

.auxer-demo__group {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.auxer-demo__btn {
  padding: 4px 10px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-2);
  font-size: 13px;
  line-height: 1.4;
  cursor: pointer;
  transition:
    border-color 0.15s,
    color 0.15s,
    background-color 0.15s;

  &:hover {
    border-color: #18a058;
    color: #18a058;
  }

  &.is-active {
    border-color: #18a058;
    background: rgb(24 160 88 / 10%);
    color: #18a058;
    font-weight: 500;
  }
}

.auxer-demo__stage {
  height: 420px;
  background: #f8f9fb;
}

.auxer-demo__foot {
  padding: 8px 14px;
  border-top: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-3);
  font-size: 12px;
  text-align: center;
}
</style>
