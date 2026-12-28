<script setup lang="ts">
import type { FlowStore, Size } from '@auxer/flow'
import { shallowRef, useTemplateRef } from 'vue'

import { provideFlow } from './context'
import FlowCanvas, {
  type CanvasStats,
  type InteractionMode,
  type RenderBackend,
  type ViewportMode
} from './FlowCanvas.vue'
import FlowHud from './FlowHud.vue'
import FlowMinimap from './FlowMinimap.vue'
import FlowToolbar from './FlowToolbar.vue'
import NodePalette from './NodePalette.vue'

const props = withDefaults(
  defineProps<{
    store: FlowStore
    backend?: RenderBackend
    /** Defaults to `'edit'`. */
    interaction?: InteractionMode
    /** Defaults to `'free'`. */
    viewport?: ViewportMode
    focusNeighborhood?: boolean
    snap?: boolean
    minimap?: boolean
  }>(),
  {
    backend: 'canvas',
    interaction: 'edit',
    viewport: 'free',
    focusNeighborhood: true,
    snap: true,
    minimap: true
  }
)

provideFlow(props.store)

const emit = defineEmits<{
  stats: [stats: CanvasStats]
}>()

const canvas = useTemplateRef<InstanceType<typeof FlowCanvas>>('canvas')
const stats = shallowRef<CanvasStats | null>(null)
const canvasSize = shallowRef<Size>({ width: 0, height: 0 })

const onStats = (value: CanvasStats) => {
  stats.value = value
  emit('stats', value)
}

const onResize = (size: Size) => {
  canvasSize.value = size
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
      <NodePalette v-if="interaction === 'edit'" />
      <div class="flow-editor__stage">
        <FlowCanvas
          ref="canvas"
          :store="store"
          :backend="backend"
          :interaction="interaction"
          :viewport="viewport"
          :focus-neighborhood="focusNeighborhood"
          :snap="snap"
          @stats="onStats"
          @resize="onResize"
        />
        <FlowMinimap v-if="minimap" :store="store" :canvas-size="canvasSize" />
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
