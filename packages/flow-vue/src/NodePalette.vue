<script setup lang="ts">
import type { NodeTypeDefinition } from '@auxer/flow'
import { computed, onBeforeUnmount, shallowRef, watch } from 'vue'

import { useFlow } from './context'
import { resolveMessages, type PartialFlowMessages } from './locale'
import NodePaletteItem from './NodePaletteItem.vue'

const props = defineProps<{
  messages?: PartialFlowMessages
}>()

const flow = useFlow()
const text = computed(() =>
  props.messages ? resolveMessages(props.messages).palette : flow.messages.value.palette
)

const definitions = shallowRef<NodeTypeDefinition[]>([])
let unsub: (() => void) | null = null

const stop = watch(
  flow.store,
  (store) => {
    unsub?.()
    definitions.value = store.nodeTypes.list()
    unsub = store.nodeTypes.subscribe(() => {
      definitions.value = store.nodeTypes.list()
    })
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  stop()
  unsub?.()
})
</script>

<template>
  <aside class="flow-palette">
    <header class="flow-palette__header">{{ text.title }}</header>
    <div class="flow-palette__body">
      <p v-if="definitions.length === 0" class="flow-palette__empty">{{ text.empty }}</p>
      <ul v-else class="flow-palette__list">
        <NodePaletteItem
          v-for="definition in definitions"
          :key="definition.type"
          :definition="definition"
        />
      </ul>
    </div>
  </aside>
</template>

<style scoped lang="scss">
$border: var(--auxer-border, rgb(0 0 0 / 9%));

.flow-palette {
  display: flex;
  flex-direction: column;
  width: 200px;
  flex: none;
  border-right: 1px solid $border;
  background: var(--auxer-surface, #fff);
}

.flow-palette__header {
  flex: none;
  display: flex;
  align-items: center;
  height: 32px;
  padding: 0 16px;
  border-bottom: 1px solid $border;
  font-size: 14px;
  font-weight: 500;
}

.flow-palette__body {
  flex: 1;
  min-height: 0;
  padding: 12px;
  overflow: auto;
}

.flow-palette__empty {
  margin: 0;
  padding: 24px 0;
  color: var(--auxer-text-muted, rgb(0 0 0 / 45%));
  font-size: 12px;
  text-align: center;
}

.flow-palette__list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
  padding: 0;
  margin: 0;
  list-style: none;
}
</style>
