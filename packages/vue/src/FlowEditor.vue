<script setup lang="ts">
import type { FlowStore } from '@auxer/core'
import { shallowRef, useTemplateRef } from 'vue'

import { provideFlow } from './context'
import FlowCanvas, { type CanvasStats } from './FlowCanvas.vue'
import FlowHud from './FlowHud.vue'
import FlowToolbar from './FlowToolbar.vue'
import NodePalette from './NodePalette.vue'

const props = defineProps<{
  store: FlowStore
}>()

provideFlow(props.store)

const emit = defineEmits<{
  stats: [stats: CanvasStats]
}>()

const canvas = useTemplateRef<InstanceType<typeof FlowCanvas>>('canvas')
const stats = shallowRef<CanvasStats | null>(null)

const onStats = (value: CanvasStats) => {
  stats.value = value
  emit('stats', value)
}

defineExpose({
  fitView: () => canvas.value?.fitView(),
  invalidate: () => canvas.value?.invalidate(),
  getController: () => canvas.value?.getController() ?? null,
  getFrameCount: () => canvas.value?.getFrameCount() ?? 0,
  getSize: () => canvas.value?.getSize() ?? { width: 0, height: 0 },
  getLastFrameMs: () => canvas.value?.getLastFrameMs() ?? 0
})
</script>

<template>
  <div class="flow-editor">
    <FlowToolbar />
    <div class="flow-editor__body">
      <NodePalette />
      <div class="flow-editor__stage">
        <FlowCanvas ref="canvas" :store="store" @stats="onStats" />
        <FlowHud :stats="stats" />
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
// The editor fills the element it is mounted into; that element needs a height of its own.
.flow-editor {
  display: flex;
  flex-direction: column;
  height: 100%;
  font-size: 14px;
  color: rgb(0 0 0 / 82%);
}

.flow-editor__body {
  display: flex;
  flex: 1;
  min-height: 0;
}

.flow-editor__stage {
  position: relative;
  flex: 1;
  min-width: 0;
}
</style>
