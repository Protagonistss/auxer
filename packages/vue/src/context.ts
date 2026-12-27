import { FlowController, FlowStore } from '@auxer/core'
import { inject, provide, shallowRef, type InjectionKey, type ShallowRef } from 'vue'

export interface FlowContext {
  store: FlowStore
  /** Set by `<FlowCanvas>` once it is mounted. */
  controller: ShallowRef<FlowController | null>
}

const FlowKey: InjectionKey<FlowContext> = Symbol('auxer-flow')

export const provideFlow = (store: FlowStore): FlowContext => {
  const context: FlowContext = { store, controller: shallowRef(null) }
  provide(FlowKey, context)
  return context
}

export const useFlow = (): FlowContext => {
  const context = inject(FlowKey)
  if (!context)
    throw new Error('[auxer] useFlow() must be called inside a component that called provideFlow()')
  return context
}
