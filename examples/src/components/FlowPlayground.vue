<script setup lang="ts">
import { FlowStore } from '@auxer/core'
import { createRandomFlow } from '@auxer/core/testing'
import { FlowEditor } from '@auxer/vue'
import { NSelect } from 'naive-ui'
import { computed, nextTick, onMounted, ref, shallowRef, useTemplateRef } from 'vue'

import { runBenchmark } from '../benchmark'

interface Dataset {
  label: string
  value: number
  layers: number
  columns: number
}

const DATASETS: Dataset[] = [
  { label: '1 千节点', value: 0, layers: 25, columns: 40 },
  { label: '1 万节点', value: 1, layers: 100, columns: 100 },
  { label: '5 万节点', value: 2, layers: 200, columns: 250 }
]

const params = new URLSearchParams(window.location.search)
const options = computed(() => DATASETS.map(({ label, value }) => ({ label, value })))

const editor = useTemplateRef<InstanceType<typeof FlowEditor>>('editor')
const store = shallowRef(new FlowStore())
const dataset = ref(Number(params.get('dataset') ?? 1))
const loadMs = ref(0)
const result = shallowRef<string | null>(null)
const running = ref(false)

/** Build a diagram and show all of it. The store is swapped, which the canvas picks up. */
const load = async (index: number) => {
  const { layers, columns } = DATASETS[index]
  const started = performance.now()
  const next = new FlowStore()
  next.load(createRandomFlow({ layers, columns }))
  loadMs.value = performance.now() - started
  result.value = null
  store.value = next
  await nextTick()
  editor.value?.fitView()
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  )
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
      store: store.value,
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

onMounted(() => (params.get('bench') === '1' ? benchmark() : load(dataset.value)))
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
      <span class="playground__meta">
        {{ store.nodes.size.toLocaleString() }} 节点 · {{ store.edges.size.toLocaleString() }} 边 ·
        建图 {{ loadMs.toFixed(1) }} ms
      </span>
      <span v-if="running" class="playground__meta">基准测试运行中…</span>
    </div>
    <div class="playground__editor">
      <FlowEditor ref="editor" :store="store" />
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
  align-items: center;
  gap: 16px;
  height: 44px;
  padding: 0 12px;
  border-bottom: 1px solid rgb(0 0 0 / 9%);
  background: #f2f3f5;
  font-size: 13px;
}

.playground__label {
  display: flex;
  align-items: center;
  gap: 8px;
}

.playground__select {
  width: 140px;
}

.playground__meta {
  color: rgb(0 0 0 / 45%);
  font-variant-numeric: tabular-nums;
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
