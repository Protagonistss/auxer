<script setup lang="ts">
import NodePaletteItem from './NodePaletteItem.vue'
import { useFlowStore } from './useFlow'

const store = useFlowStore()
const definitions = store.nodeTypes.list()
</script>

<template>
  <aside class="flow-palette">
    <header class="flow-palette__header">节点</header>
    <div class="flow-palette__body">
      <p v-if="definitions.length === 0" class="flow-palette__empty">没有可用的节点类型</p>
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
$border: rgb(0 0 0 / 9%);

.flow-palette {
  display: flex;
  flex-direction: column;
  width: 200px;
  flex: none;
  border-right: 1px solid $border;
  background: #fff;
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
  padding: 12px 12px;
  overflow: auto;
}

.flow-palette__empty {
  margin: 0;
  padding: 24px 0;
  color: rgb(0 0 0 / 45%);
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
