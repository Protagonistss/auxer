import { FlowController, type ChangeType, type FlowStore } from '@auxer/flow'
import { computed, onBeforeUnmount, shallowRef, type ComputedRef, type ShallowRef } from 'vue'

import { useFlow } from './context'

export { provideFlow, useFlow, type FlowContext } from './context'

/** The store of the enclosing flow. */
export const useFlowStore = (): FlowStore => useFlow().store

/** The controller of the enclosing flow's canvas; `null` until the canvas is mounted. */
export const useFlowController = (): ShallowRef<FlowController | null> => useFlow().controller

/**
 * A counter that increases whenever the store reports one of `types`. Read `.value` inside a
 * computed to make it re-evaluate, e.g. `computed(() => { version.value; return store.viewport })`.
 */
export const useFlowVersion = (
  store: FlowStore,
  types?: readonly ChangeType[]
): ShallowRef<number> => {
  const version = shallowRef(0)
  const unsubscribe = store.subscribe((change) => {
    if (!types || types.includes(change.type)) version.value++
  })
  onBeforeUnmount(unsubscribe)
  return version
}

/** Run `fn` whenever the store reports one of `types`. */
export const useFlowEffect = (
  store: FlowStore,
  types: readonly ChangeType[],
  fn: () => void
): void => {
  const unsubscribe = store.subscribe((change) => {
    if (types.includes(change.type)) fn()
  })
  onBeforeUnmount(unsubscribe)
}

/** The viewport as a reactive snapshot. */
export const useViewport = (
  store: FlowStore
): ComputedRef<Readonly<{ x: number; y: number; zoom: number }>> => {
  const version = useFlowVersion(store, ['viewport', 'document'])
  return computed(() => {
    void version.value
    return { ...store.viewport }
  })
}

export const useHistory = (
  store: FlowStore
): ComputedRef<{ canUndo: boolean; canRedo: boolean }> => {
  const version = useFlowVersion(store, ['history', 'document'])
  return computed(() => {
    void version.value
    return { canUndo: store.canUndo, canRedo: store.canRedo }
  })
}

/** The selected ids as a reactive snapshot. */
export const useSelection = (store: FlowStore): ComputedRef<readonly string[]> => {
  const version = useFlowVersion(store, ['selection', 'nodes', 'edges', 'document'])
  return computed(() => {
    void version.value
    return [...store.selection]
  })
}

export const useCounts = (store: FlowStore): ComputedRef<{ nodes: number; edges: number }> => {
  const version = useFlowVersion(store, ['nodes', 'edges', 'document'])
  return computed(() => {
    void version.value
    return { nodes: store.nodes.size, edges: store.edges.size }
  })
}
