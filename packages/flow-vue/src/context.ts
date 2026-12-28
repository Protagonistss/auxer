import type { FlowController, FlowStore } from '@auxer/flow'
import {
  computed,
  inject,
  provide,
  shallowRef,
  toValue,
  type ComputedRef,
  type InjectionKey,
  type MaybeRefOrGetter,
  type ShallowRef
} from 'vue'

import { resolveMessages, type FlowMessages, type PartialFlowMessages } from './locale'

export interface FlowContext {
  /** Reactive reference to the active `FlowStore`. */
  store: ComputedRef<FlowStore>
  /** Set by `<FlowCanvas>` once it is mounted. */
  controller: ShallowRef<FlowController | null>
  /** Resolved UI messages for built-in chrome components. */
  messages: ComputedRef<FlowMessages>
}

const FlowKey: InjectionKey<FlowContext> = Symbol('auxer-flow')

export const provideFlow = (
  store: MaybeRefOrGetter<FlowStore>,
  messages?: MaybeRefOrGetter<PartialFlowMessages | undefined>
): FlowContext => {
  const context: FlowContext = {
    store: computed(() => toValue(store)),
    controller: shallowRef(null),
    messages: computed(() => resolveMessages(toValue(messages)))
  }
  provide(FlowKey, context)
  return context
}

/** Returns the enclosing `FlowContext`, or `null` when used outside `provideFlow()`. */
export const useFlowOptional = (): FlowContext | null => inject(FlowKey, null)

export const useFlow = (): FlowContext => {
  const context = useFlowOptional()
  if (!context) {
    throw new Error('[auxer] useFlow() must be called inside a component that called provideFlow()')
  }
  return context
}
