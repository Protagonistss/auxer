<script setup lang="ts">
import type { NodeTypeDefinition } from '@auxer/core'
import { computed, useTemplateRef } from 'vue'

import { useFlow } from './context'
import { useNodeTypeDraggable } from './dragAndDrop'

const props = defineProps<{
  definition: NodeTypeDefinition
}>()

const { controller } = useFlow()
const root = useTemplateRef<HTMLElement>('root')
useNodeTypeDraggable(root, () => props.definition.type)

const shapeClass = computed(() => `is-${props.definition.shape}`)

/** Clicking (or tapping) adds the node in the middle of the view, for when dragging is awkward. */
const onClick = () => controller.value?.addNodeAtCenter(props.definition.type)
</script>

<template>
  <li
    ref="root"
    class="flow-palette-item"
    role="button"
    tabindex="0"
    :aria-label="`添加${definition.label}`"
    @click="onClick"
    @keydown.enter.prevent="onClick"
  >
    <span
      class="flow-palette-item__shape"
      :class="shapeClass"
      :style="{ aspectRatio: `${definition.width} / ${definition.height}` }"
    />
    <span class="flow-palette-item__label">{{ definition.label }}</span>
  </li>
</template>

<style scoped lang="scss">
.flow-palette-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 10px 4px;
  border-radius: 6px;
  cursor: grab;
  user-select: none;

  &:hover,
  &:focus-visible {
    background: rgb(0 0 0 / 5%);
    outline: none;
  }

  // Set by pragmatic-drag-and-drop on the element that is being dragged.
  &[data-pdnd-dragging='true'] {
    opacity: 0.4;
  }
}

.flow-palette-item__shape {
  display: block;
  width: 48px;
  max-height: 34px;
  border: 1.5px solid rgb(24 160 88 / 70%);
  background: #fff;

  &.is-pill {
    border-radius: 999px;
  }
  &.is-rounded {
    border-radius: 8px;
  }
  &.is-diamond {
    width: 38px;
    transform: rotate(45deg) scale(0.8);
  }
  &.is-circle {
    width: 34px;
    border-radius: 50%;
  }
}

.flow-palette-item__label {
  font-size: 12px;
  color: rgb(0 0 0 / 65%);
}
</style>
