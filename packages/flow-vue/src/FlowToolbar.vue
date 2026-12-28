<script setup lang="ts">
import type { FlowController, Tool } from '@auxer/flow'
import { computed, onBeforeUnmount, shallowRef, watch } from 'vue'

import { useFlow } from './context'
import { resolveMessages, type PartialFlowMessages } from './locale'
import { useCounts, useHistory, useSelection, useViewport } from './useFlow'

const props = defineProps<{
  messages?: PartialFlowMessages
}>()

const flow = useFlow()
const store = flow.store
const controller = flow.controller
const text = computed(() =>
  props.messages ? resolveMessages(props.messages).toolbar : flow.messages.value.toolbar
)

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
    <div class="flow-toolbar__group" role="group" :aria-label="text.toolsGroup">
      <button
        type="button"
        class="flow-toolbar__button"
        :class="{ 'is-active': tool === 'select' }"
        :aria-pressed="tool === 'select'"
        @click="setTool('select')"
      >
        {{ text.select }}
      </button>
      <button
        type="button"
        class="flow-toolbar__button"
        :class="{ 'is-active': tool === 'hand' }"
        :aria-pressed="tool === 'hand'"
        @click="setTool('hand')"
      >
        {{ text.hand }}
      </button>
    </div>

    <span class="flow-toolbar__divider" role="separator" />

    <div class="flow-toolbar__group" role="group" :aria-label="text.historyGroup">
      <button
        type="button"
        class="flow-toolbar__button"
        :disabled="isReadonly || !history.canUndo"
        title="Ctrl+Z"
        @click="store.undo()"
      >
        {{ text.undo }}
      </button>
      <button
        type="button"
        class="flow-toolbar__button"
        :disabled="isReadonly || !history.canRedo"
        title="Ctrl+Shift+Z"
        @click="store.redo()"
      >
        {{ text.redo }}
      </button>
    </div>

    <span class="flow-toolbar__divider" role="separator" />

    <div class="flow-toolbar__group" role="group" :aria-label="text.zoomGroup">
      <button
        type="button"
        class="flow-toolbar__button"
        :title="text.zoomOut"
        @click="run((c) => c.zoomBy(1 / 1.25))"
      >
        −
      </button>
      <button
        type="button"
        class="flow-toolbar__button flow-toolbar__zoom"
        tabindex="-1"
        @click="run((c) => c.fitView())"
      >
        {{ zoomPercent }}
      </button>
      <button
        type="button"
        class="flow-toolbar__button"
        :title="text.zoomIn"
        @click="run((c) => c.zoomBy(1.25))"
      >
        +
      </button>
    </div>

    <span class="flow-toolbar__divider" role="separator" />

    <div class="flow-toolbar__group" role="group" :aria-label="text.editGroup">
      <button
        type="button"
        class="flow-toolbar__button"
        :disabled="isReadonly || selection.length === 0"
        title="Ctrl+D"
        @click="run((c) => c.duplicateSelection())"
      >
        {{ text.duplicate }}
      </button>
      <button
        type="button"
        class="flow-toolbar__button"
        :disabled="isReadonly || selection.length === 0"
        title="Delete"
        @click="store.deleteSelection()"
      >
        {{ text.delete }}{{ selection.length > 1 ? ` (${selection.length})` : '' }}
      </button>
    </div>

    <span class="flow-toolbar__spacer" />

    <span class="flow-toolbar__counts">{{ text.counts(counts.nodes, counts.edges) }}</span>
  </header>
</template>

<style scoped lang="scss">
$accent: var(--auxer-accent, var(--flow-accent, #18a058));
$border: var(--auxer-border, rgb(0 0 0 / 9%));

.flow-toolbar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 4px;
  height: 40px;
  padding: 0 8px;
  border-bottom: 1px solid $border;
  background: var(--auxer-surface, #fff);
  color: var(--auxer-text, rgb(0 0 0 / 82%));
  font-size: 13px;
}

.flow-toolbar__group {
  display: inline-flex;
}

.flow-toolbar__button {
  appearance: none;
  height: 28px;
  padding: 0 10px;
  border: 1px solid rgb(0 0 0 / 18%);
  border-radius: 0;
  background: var(--auxer-surface, #fff);
  color: inherit;
  font: inherit;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;

  &:first-child {
    border-radius: 3px 0 0 3px;
  }

  &:last-child {
    border-radius: 0 3px 3px 0;
  }

  & + & {
    margin-left: -1px;
  }

  &:hover:not(:disabled, .is-active) {
    background: rgb(0 0 0 / 4%);
  }

  &:focus-visible {
    position: relative;
    z-index: 1;
    outline: 2px solid $accent;
    outline-offset: -2px;
  }

  &.is-active {
    border-color: color-mix(in srgb, $accent 60%, transparent);
    background: color-mix(in srgb, $accent 10%, transparent);
    color: $accent;
  }

  &:disabled {
    background: rgb(0 0 0 / 3%);
    color: rgb(0 0 0 / 38%);
    cursor: not-allowed;
  }
}

.flow-toolbar__zoom {
  min-width: 56px;
  font-variant-numeric: tabular-nums;
}

.flow-toolbar__divider {
  width: 1px;
  height: 16px;
  margin: 0 4px;
  background: $border;
}

.flow-toolbar__spacer {
  flex: 1;
}

.flow-toolbar__counts {
  padding-right: 8px;
  color: var(--auxer-text-muted, rgb(0 0 0 / 45%));
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
</style>
