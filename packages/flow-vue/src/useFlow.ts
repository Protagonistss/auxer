import type { ChangeType, FlowController, FlowStore } from '@auxer/flow'
import {
  computed,
  onBeforeUnmount,
  shallowRef,
  toValue,
  watch,
  type ComputedRef,
  type MaybeRefOrGetter,
  type ShallowRef
} from 'vue'

import { useFlow } from './context'

export { provideFlow, useFlow, useFlowOptional, type FlowContext } from './context'

/** Reactive reference to the enclosing flow's store. */
export const useFlowStore = (): ComputedRef<FlowStore> => useFlow().store

/** The controller of the enclosing flow's canvas; `null` until the canvas is mounted. */
export const useFlowController = (): ShallowRef<FlowController | null> => useFlow().controller

/**
 * A counter that increases whenever `store` reports one of `types`. Re-subscribes automatically if
 * a reactive store ref/getter switches to a new `FlowStore` instance.
 */
export const useFlowVersion = (
  store: MaybeRefOrGetter<FlowStore>,
  types?: readonly ChangeType[]
): ShallowRef<number> => {
  const version = shallowRef(0)
  let unsubscribe: (() => void) | null = null

  const stop = watch(
    () => toValue(store),
    (current) => {
      unsubscribe?.()
      unsubscribe = current.subscribe((change) => {
        if (!types || types.includes(change.type)) version.value++
      })
      version.value++
    },
    { immediate: true }
  )

  onBeforeUnmount(() => {
    stop()
    unsubscribe?.()
  })
  return version
}

/** Run `fn` whenever `store` reports one of `types`. */
export const useFlowEffect = (
  store: MaybeRefOrGetter<FlowStore>,
  types: readonly ChangeType[],
  fn: () => void
): void => {
  let unsubscribe: (() => void) | null = null

  const stop = watch(
    () => toValue(store),
    (current) => {
      unsubscribe?.()
      unsubscribe = current.subscribe((change) => {
        if (types.includes(change.type)) fn()
      })
    },
    { immediate: true }
  )

  onBeforeUnmount(() => {
    stop()
    unsubscribe?.()
  })
}

/** The viewport as a reactive snapshot. */
export const useViewport = (
  store: MaybeRefOrGetter<FlowStore>
): ComputedRef<Readonly<{ x: number; y: number; zoom: number }>> => {
  const version = useFlowVersion(store, ['viewport', 'document'])
  return computed(() => {
    void version.value
    return { ...toValue(store).viewport }
  })
}

export const useHistory = (
  store: MaybeRefOrGetter<FlowStore>
): ComputedRef<{ canUndo: boolean; canRedo: boolean }> => {
  const version = useFlowVersion(store, ['history', 'document'])
  return computed(() => {
    void version.value
    const current = toValue(store)
    return { canUndo: current.canUndo, canRedo: current.canRedo }
  })
}

/** The selected ids as a reactive snapshot. */
export const useSelection = (
  store: MaybeRefOrGetter<FlowStore>
): ComputedRef<readonly string[]> => {
  const version = useFlowVersion(store, ['selection', 'nodes', 'edges', 'document'])
  return computed(() => {
    void version.value
    return [...toValue(store).selection]
  })
}

export const useCounts = (
  store: MaybeRefOrGetter<FlowStore>
): ComputedRef<{ nodes: number; edges: number }> => {
  const version = useFlowVersion(store, ['nodes', 'edges', 'document'])
  return computed(() => {
    void version.value
    const current = toValue(store)
    return { nodes: current.nodes.size, edges: current.edges.size }
  })
}
