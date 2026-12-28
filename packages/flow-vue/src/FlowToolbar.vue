<script setup lang="ts">
import type { FlowController, Tool } from '@auxer/flow'
import { NButton, NButtonGroup, NDivider } from 'naive-ui'
import { computed, onBeforeUnmount, shallowRef, watch } from 'vue'

import {
  useCounts,
  useFlowController,
  useFlowStore,
  useHistory,
  useSelection,
  useViewport
} from './useFlow'

const store = useFlowStore()
const controller = useFlowController()
const history = useHistory(store)
const selection = useSelection(store)
const viewport = useViewport(store)
const counts = useCounts(store)

const controllerTick = shallowRef(0)
let unsubController: (() => void) | null = null
watch(
  controller,
  (next) => {
    unsubController?.()
    unsubController = next ? next.subscribe(() => controllerTick.value++) : null
    controllerTick.value++
  },
  { immediate: true }
)
onBeforeUnmount(() => unsubController?.())

const zoomPercent = computed(() => `${Math.round(viewport.value.zoom * 100)}%`)
const tool = computed<Tool>(() => {
  void controllerTick.value
  return controller.value?.tool ?? 'select'
})
const isReadonly = computed(() => {
  void controllerTick.value
  return controller.value?.readonly ?? false
})

const setTool = (next: Tool) => controller.value?.setTool(next)
const run = (fn: (controller: FlowController) => void) => {
  if (controller.value) fn(controller.value)
}
</script>

<template>
  <header class="flow-toolbar">
    <NButtonGroup size="small">
      <NButton
        :type="tool === 'select' ? 'primary' : 'default'"
        :secondary="tool === 'select'"
        @click="setTool('select')"
      >
        选择
      </NButton>
      <NButton
        :type="tool === 'hand' ? 'primary' : 'default'"
        :secondary="tool === 'hand'"
        @click="setTool('hand')"
      >
        抓手
      </NButton>
    </NButtonGroup>

    <NDivider vertical />

    <NButtonGroup size="small">
      <NButton :disabled="isReadonly || !history.canUndo" title="Ctrl+Z" @click="store.undo()">
        撤销
      </NButton>
      <NButton
        :disabled="isReadonly || !history.canRedo"
        title="Ctrl+Shift+Z"
        @click="store.redo()"
      >
        重做
      </NButton>
    </NButtonGroup>

    <NDivider vertical />

    <NButtonGroup size="small">
      <NButton title="缩小" @click="run((c) => c.zoomBy(1 / 1.25))">−</NButton>
      <NButton class="flow-toolbar__zoom" :focusable="false" @click="run((c) => c.fitView())">
        {{ zoomPercent }}
      </NButton>
      <NButton title="放大" @click="run((c) => c.zoomBy(1.25))">+</NButton>
    </NButtonGroup>

    <NDivider vertical />

    <NButtonGroup size="small">
      <NButton
        :disabled="isReadonly || selection.length === 0"
        title="Ctrl+D"
        @click="run((c) => c.duplicateSelection())"
      >
        克隆
      </NButton>
      <NButton
        :disabled="isReadonly || selection.length === 0"
        title="Delete"
        @click="store.deleteSelection()"
      >
        删除{{ selection.length > 1 ? ` (${selection.length})` : '' }}
      </NButton>
    </NButtonGroup>

    <span class="flow-toolbar__spacer" />

    <span class="flow-toolbar__counts">{{ counts.nodes }} 节点 · {{ counts.edges }} 边</span>
  </header>
</template>

<style scoped lang="scss">
.flow-toolbar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 4px;
  height: 40px;
  padding: 0 8px;
  border-bottom: 1px solid rgb(0 0 0 / 9%);
  background: #fff;
}

.flow-toolbar__zoom {
  min-width: 56px;
  font-variant-numeric: tabular-nums;
}

.flow-toolbar__spacer {
  flex: 1;
}

.flow-toolbar__counts {
  padding-right: 8px;
  color: rgb(0 0 0 / 45%);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
</style>
