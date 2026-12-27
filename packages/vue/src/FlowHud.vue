<script setup lang="ts">
import { computed } from 'vue'

import type { CanvasStats } from './FlowCanvas.vue'

const props = defineProps<{
  stats: CanvasStats | null
}>()

const idle = computed(() => props.stats === null || props.stats.fps === 0)
const zoom = computed(() => (props.stats ? `${Math.round(props.stats.zoom * 100)}%` : '—'))
</script>

<template>
  <aside class="flow-hud" aria-live="off">
    <dl class="flow-hud__stats">
      <div>
        <dt>fps</dt>
        <dd :class="{ 'is-idle': idle }">{{ stats ? (idle ? '空闲' : stats.fps) : '—' }}</dd>
      </div>
      <div>
        <dt>帧耗时</dt>
        <dd>{{ stats ? `${stats.frameMs.toFixed(2)} ms` : '—' }}</dd>
      </div>
      <div>
        <dt>节点</dt>
        <dd>{{ stats ? `${stats.visibleNodes} / ${stats.totalNodes}` : '—' }}</dd>
      </div>
      <div>
        <dt>边</dt>
        <dd>{{ stats ? `${stats.visibleEdges} / ${stats.totalEdges}` : '—' }}</dd>
      </div>
      <div>
        <dt>缩放</dt>
        <dd>{{ zoom }}</dd>
      </div>
    </dl>
    <p class="flow-hud__hint">
      拖背景平移 · 滚轮缩放 · 双击改名 · 拖角缩放 · Alt 禁吸附 · Shift 框选 · Ctrl+C/V/D · Ctrl+Z
    </p>
  </aside>
</template>

<style scoped lang="scss">
.flow-hud {
  position: absolute;
  right: 12px;
  bottom: 12px;
  max-width: calc(100% - 24px);
  padding: 8px 12px;
  border-radius: 8px;
  background: rgb(255 255 255 / 88%);
  box-shadow: 0 2px 12px rgb(0 0 0 / 12%);
  backdrop-filter: blur(6px);
  font-size: 12px;
  pointer-events: none;
  user-select: none;
}

.flow-hud__stats {
  display: flex;
  gap: 14px;
  margin: 0;

  div {
    display: flex;
    gap: 4px;
  }
  dt {
    color: rgb(0 0 0 / 45%);
  }
  dd {
    margin: 0;
    font-variant-numeric: tabular-nums;

    &.is-idle {
      color: rgb(24 160 88);
    }
  }
}

.flow-hud__hint {
  margin: 4px 0 0;
  color: rgb(0 0 0 / 45%);
}
</style>
