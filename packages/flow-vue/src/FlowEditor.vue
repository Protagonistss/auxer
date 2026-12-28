<script setup lang="ts">
import type {
  EditTarget,
  FlowEdge,
  FlowStore,
  Hover,
  Size,
  Viewport,
  WheelBehavior
} from '@auxer/flow'
import type { ThemeOverrides } from '@auxer/flow/renderer'
import { shallowRef, useTemplateRef } from 'vue'

import { provideFlow } from './context'
import FlowCanvas, {
  type CanvasStats,
  type FlowCanvasHandle,
  type InteractionMode,
  type RenderBackend,
  type RendererFactory,
  type ViewportMode
} from './FlowCanvas.vue'
import FlowHud from './FlowHud.vue'
import FlowMinimap from './FlowMinimap.vue'
import FlowToolbar from './FlowToolbar.vue'
import type { PartialFlowMessages } from './locale'
import NodePalette from './NodePalette.vue'

const props = withDefaults(
  defineProps<{
    store: FlowStore
    backend?: RenderBackend
    /** Defaults to `'edit'`. */
    interaction?: InteractionMode
    /** Defaults to `'free'`. */
    viewport?: ViewportMode
    wheelBehavior?: WheelBehavior
    inlineEdit?: boolean
    ariaLabel?: string
    focusNeighborhood?: boolean
    snap?: boolean
    minimap?: boolean
    hud?: boolean
    theme?: ThemeOverrides
    messages?: PartialFlowMessages
    createRenderer?: RendererFactory
  }>(),
  {
    backend: 'canvas',
    interaction: 'edit',
    viewport: 'free',
    wheelBehavior: 'zoom',
    inlineEdit: true,
    focusNeighborhood: true,
    snap: true,
    minimap: true,
    hud: true
  }
)

provideFlow(
  () => props.store,
  () => props.messages
)

const emit = defineEmits<{
  stats: [stats: CanvasStats]
  resize: [size: Size]
  selectChange: [ids: readonly string[]]
  hoverChange: [hover: Hover]
  viewportChange: [viewport: Viewport]
  connect: [edge: FlowEdge]
  editRequest: [target: EditTarget]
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
  emit('resize', size)
}

const handle: FlowCanvasHandle = {
  fitView: () => canvas.value?.fitView(),
  invalidate: () => canvas.value?.invalidate(),
  getController: () => canvas.value?.getController() ?? null,
  getFrameCount: () => canvas.value?.getFrameCount() ?? 0,
  getSize: () => canvas.value?.getSize() ?? { width: 0, height: 0 },
  getLastFrameMs: () => canvas.value?.getLastFrameMs() ?? 0
}
defineExpose(handle)
</script>

<template>
  <div class="flow-editor">
    <slot name="toolbar">
      <FlowToolbar />
    </slot>
    <div class="flow-editor__body">
      <slot v-if="interaction === 'edit'" name="palette">
        <NodePalette />
      </slot>
      <div class="flow-editor__stage">
        <FlowCanvas
          ref="canvas"
          :store="store"
          :backend="backend"
          :interaction="interaction"
          :viewport="viewport"
          :wheel-behavior="wheelBehavior"
          :inline-edit="inlineEdit"
          :aria-label="ariaLabel"
          :focus-neighborhood="focusNeighborhood"
          :snap="snap"
          :theme="theme"
          :create-renderer="createRenderer"
          @stats="onStats"
          @resize="onResize"
          @select-change="emit('selectChange', $event)"
          @hover-change="emit('hoverChange', $event)"
          @viewport-change="emit('viewportChange', $event)"
          @connect="emit('connect', $event)"
          @edit-request="emit('editRequest', $event)"
        />
        <slot v-if="minimap" name="minimap" :canvas-size="canvasSize">
          <FlowMinimap :store="store" :canvas-size="canvasSize" :theme="theme" />
        </slot>
        <slot v-if="hud" name="hud" :stats="stats">
          <FlowHud :stats="stats" />
        </slot>
        <slot name="overlay" :stats="stats" :canvas-size="canvasSize" />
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
  color: var(--auxer-text, rgb(0 0 0 / 82%));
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
