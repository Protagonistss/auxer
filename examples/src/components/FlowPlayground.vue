<script setup lang="ts">
import { FlowStore, type EdgeRouter } from '@auxer/flow'
import { FlowEditor, zhCN, type RenderBackend } from '@auxer/flow-vue'
import { layoutStore } from '@auxer/flow/layout'
import { applyStateMachine } from '@auxer/flow/state-machine'
import {
  createRandomFlow,
  createWorkflowSample,
  type RandomFlowTopology
} from '@auxer/flow/testing'
import { NButton, NSelect, NSwitch } from 'naive-ui'
import { computed, nextTick, onMounted, ref, shallowRef, useTemplateRef } from 'vue'

import { runBenchmark } from '../benchmark'
import { REQUIREMENT_SPEC, ROLES } from '../stateMachineSample'

interface Dataset {
  label: string
  value: number
  layers?: number
  columns?: number
  sample?: 'workflow' | 'state-machine'
}

const DATASETS: Dataset[] = [
  { label: '流程示例 (10 节点)', value: 3, sample: 'workflow' },
  { label: '状态机示例 (工作台规格)', value: 4, sample: 'state-machine' },
  { label: '1 千节点', value: 0, layers: 25, columns: 40 },
  { label: '1 万节点', value: 1, layers: 100, columns: 100 },
  { label: '5 万节点', value: 2, layers: 200, columns: 250 }
]

const ROUTER_OPTIONS: Array<{ label: string; value: EdgeRouter }> = [
  { label: '圆角正交 (车道避让)', value: 'orthogonal' },
  { label: '总线汇流 (Bus)', value: 'bus' },
  { label: '平滑贝塞尔', value: 'bezier' },
  { label: '直线', value: 'straight' }
]

const TOPOLOGY_OPTIONS: Array<{ label: string; value: RandomFlowTopology }> = [
  { label: '局部业务拓扑', value: 'local' },
  { label: '极端随机网', value: 'random' }
]

const BACKEND_OPTIONS: Array<{ label: string; value: RenderBackend }> = [
  { label: 'Canvas 2D', value: 'canvas' },
  { label: 'SVG 矢量', value: 'svg' }
]

const params = new URLSearchParams(window.location.search)
const isBench = params.get('bench') === '1'
const options = computed(() => DATASETS.map(({ label, value }) => ({ label, value })))

const editor = useTemplateRef<InstanceType<typeof FlowEditor>>('editor')
const store = new FlowStore()
const dataset = ref(Number(params.get('dataset') ?? 0))
const router = ref<EdgeRouter>(isBench ? 'bezier' : 'orthogonal')
const topology = ref<RandomFlowTopology>('local')
// ?backend=svg&readonly=1&fit=1 open the reader preset directly, for sharing and visual checks.
const backend = ref<RenderBackend>(params.get('backend') === 'svg' ? 'svg' : 'canvas')
const focusNeighborhood = ref(true)
const readonly = ref(params.get('readonly') === '1')
const fitToContainer = ref(params.get('fit') === '1')
const nodeCount = ref(0)
const edgeCount = ref(0)
const loadMs = ref(0)
const result = shallowRef<string | null>(null)
const running = ref(false)

const isSample = computed(
  () => DATASETS.find((d) => d.value === dataset.value)?.sample === 'workflow'
)

/** Build a diagram into the store and fit it into the viewport. */
const load = async (index = dataset.value) => {
  const target = DATASETS.find((d) => d.value === index) ?? DATASETS[1]
  // Guard against rendering tens of thousands of SVG DOM nodes simultaneously.
  if (
    !target.sample &&
    (target.layers ?? 0) * (target.columns ?? 0) > 2000 &&
    backend.value === 'svg'
  ) {
    backend.value = 'canvas'
  }
  const started = performance.now()
  if (target.sample === 'state-machine') {
    // The workbench only hands over its own data; direction follows the canvas width.
    applyStateMachine(store, REQUIREMENT_SPEC, {
      roles: ROLES,
      roleSeparator: '、',
      stateTypeLabel: '状态',
      badges: { initial: '初始', unreachable: '不可达' },
      containerWidth: editor.value?.$el.clientWidth
    })
  } else if (target.sample === 'workflow') {
    store.load(createWorkflowSample(router.value))
  } else {
    store.load(
      createRandomFlow({
        layers: target.layers,
        columns: target.columns,
        topology: topology.value,
        router: router.value
      })
    )
  }
  loadMs.value = performance.now() - started
  nodeCount.value = store.nodes.size
  edgeCount.value = store.edges.size
  result.value = null
  await nextTick()
  editor.value?.fitView()
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  )
}

const onRouterChange = (nextRouter: EdgeRouter) => {
  router.value = nextRouter
  store.setEdgesRouter(nextRouter)
}

const onTopologyChange = (nextTopology: RandomFlowTopology) => {
  topology.value = nextTopology
  void load(dataset.value)
}

const autoLayout = () => {
  if (store.nodes.size > 2000) return
  layoutStore(store, { options: { direction: 'TB' } })
  editor.value?.fitView()
}

/** `?bench=1`: replay fixed gestures and publish the frame times in the page. */
const benchmark = async () => {
  running.value = true
  try {
    await load(dataset.value)
    const controller = editor.value?.getController()
    if (!controller) return
    const bench = await runBenchmark({
      controller,
      store,
      canvas: editor.value?.getSize() ?? { width: 0, height: 0 },
      frameCount: () => editor.value?.getFrameCount() ?? 0,
      lastFrameMs: () => editor.value?.getLastFrameMs() ?? 0
    })
    result.value = JSON.stringify(bench, null, 2)
    console.log(bench)
  } finally {
    running.value = false
  }
}

onMounted(() => (isBench ? benchmark() : load(dataset.value)))
</script>

<template>
  <div class="playground">
    <div class="playground__bar">
      <label class="playground__label">
        数据量
        <NSelect
          v-model:value="dataset"
          class="playground__select"
          size="small"
          :options="options"
          :disabled="running"
          @update:value="load"
        />
      </label>
      <label class="playground__label">
        连线算法
        <NSelect
          :value="router"
          class="playground__select playground__select--wide"
          size="small"
          :options="ROUTER_OPTIONS"
          :disabled="running"
          @update:value="onRouterChange"
        />
      </label>
      <label v-if="!isSample" class="playground__label">
        拓扑
        <NSelect
          :value="topology"
          class="playground__select"
          size="small"
          :options="TOPOLOGY_OPTIONS"
          :disabled="running"
          @update:value="onTopologyChange"
        />
      </label>
      <label class="playground__label">
        渲染
        <NSelect
          v-model:value="backend"
          class="playground__select playground__select--narrow"
          size="small"
          :options="BACKEND_OPTIONS"
          :disabled="running || nodeCount > 2000"
        />
      </label>
      <label class="playground__label">
        聚焦链路
        <NSwitch v-model:value="focusNeighborhood" size="small" :disabled="running" />
      </label>
      <label class="playground__label">
        只读
        <NSwitch v-model:value="readonly" size="small" :disabled="running" />
      </label>
      <label class="playground__label">
        自适应
        <NSwitch v-model:value="fitToContainer" size="small" :disabled="running" />
      </label>
      <NButton
        v-if="nodeCount <= 2000"
        size="small"
        secondary
        :disabled="running || readonly"
        @click="autoLayout"
      >
        自动布局
      </NButton>
      <span class="playground__meta">
        {{ nodeCount.toLocaleString() }} 节点 · {{ edgeCount.toLocaleString() }} 边 · 建图
        {{ loadMs.toFixed(1) }} ms
      </span>
      <span v-if="running" class="playground__meta">基准测试运行中…</span>
    </div>
    <div class="playground__editor">
      <FlowEditor
        ref="editor"
        :store="store"
        :backend="backend"
        :interaction="readonly ? 'select' : 'edit'"
        :viewport="fitToContainer ? 'fit' : 'free'"
        :focus-neighborhood="focusNeighborhood"
        :minimap="!isBench"
        :messages="zhCN"
      />
    </div>
    <pre v-if="result" class="playground__bench" data-bench>{{ result }}</pre>
  </div>
</template>

<style scoped lang="scss">
.playground {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
}

.playground__bar {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 6px 12px;
  border-bottom: 1px solid rgb(0 0 0 / 9%);
  background: #f2f3f5;
  font-size: 13px;
}

.playground__label {
  display: flex;
  align-items: center;
  gap: 6px;
}

.playground__select {
  width: 144px;
}

.playground__select--wide {
  width: 168px;
}

.playground__select--narrow {
  width: 112px;
}

.playground__meta {
  color: rgb(0 0 0 / 45%);
  font-variant-numeric: tabular-nums;
}

.playground__editor {
  flex: 1;
  min-height: 0;
}

.playground__bench {
  position: absolute;
  top: 56px;
  left: 12px;
  max-height: calc(100% - 68px);
  margin: 0;
  padding: 8px 12px;
  overflow: auto;
  border-radius: 8px;
  background: rgb(255 255 255 / 92%);
  box-shadow: 0 2px 12px rgb(0 0 0 / 12%);
  font-size: 11px;
  line-height: 1.5;
}
</style>
