<script setup lang="ts">
import { computed } from 'vue'

import { useFlowOptional } from './context'
import type { CanvasStats } from './FlowCanvas.vue'
import { enUS, resolveMessages, type PartialFlowMessages } from './locale'

const props = defineProps<{
  stats: CanvasStats | null
  messages?: PartialFlowMessages
}>()

const flow = useFlowOptional()
const text = computed(() =>
  props.messages ? resolveMessages(props.messages).hud : (flow?.messages.value ?? enUS).hud
)

const idle = computed(() => props.stats === null || props.stats.fps === 0)
const zoom = computed(() => (props.stats ? `${Math.round(props.stats.zoom * 100)}%` : '—'))
</script>

<template>
  <aside class="flow-hud" aria-live="off">
    <dl class="flow-hud__stats">
      <div>
        <dt>{{ text.fps }}</dt>
        <dd :class="{ 'is-idle': idle }">{{ stats ? (idle ? text.idle : stats.fps) : '—' }}</dd>
      </div>
      <div>
        <dt>{{ text.frameTime }}</dt>
        <dd>{{ stats ? `${stats.frameMs.toFixed(2)} ms` : '—' }}</dd>
      </div>
      <div>
        <dt>{{ text.nodes }}</dt>
        <dd>{{ stats ? `${stats.visibleNodes} / ${stats.totalNodes}` : '—' }}</dd>
      </div>
      <div>
        <dt>{{ text.edges }}</dt>
        <dd>{{ stats ? `${stats.visibleEdges} / ${stats.totalEdges}` : '—' }}</dd>
      </div>
      <div>
        <dt>{{ text.zoom }}</dt>
        <dd>{{ zoom }}</dd>
      </div>
    </dl>
    <p class="flow-hud__hint">{{ text.hint }}</p>
  </aside>
</template>

<style scoped lang="scss">
$accent: var(--auxer-accent, var(--flow-accent, #18a058));

.flow-hud {
  position: absolute;
  right: 12px;
  bottom: 12px;
  max-width: calc(100% - 24px);
  padding: 8px 12px;
  border-radius: 8px;
  background: var(--auxer-hud-bg, rgb(255 255 255 / 88%));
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
    color: var(--auxer-text-muted, rgb(0 0 0 / 45%));
  }
  dd {
    margin: 0;
    font-variant-numeric: tabular-nums;

    &.is-idle {
      color: $accent;
    }
  }
}

.flow-hud__hint {
  margin: 4px 0 0;
  color: var(--auxer-text-muted, rgb(0 0 0 / 45%));
}
</style>
