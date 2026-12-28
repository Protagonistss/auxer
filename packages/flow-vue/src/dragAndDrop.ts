import {
  draggable,
  dropTargetForElements
} from '@atlaskit/pragmatic-drag-and-drop/adapter/element-adapter'
import { onBeforeUnmount, onMounted, type Ref } from 'vue'

type DragData = Record<string | symbol, unknown>
type DropTargetOptions = Parameters<typeof dropTargetForElements>[0]
export type DropHandler = NonNullable<DropTargetOptions['onDrop']>
export type CanDropHandler = NonNullable<DropTargetOptions['canDrop']>

/** Key under which a palette item carries its node type. */
const NODE_TYPE = 'auxer/node-type'

const noop = () => {}

const useLifecycle = (start: () => () => void) => {
  let cleanup: () => void = noop
  onMounted(() => {
    cleanup = start()
  })
  onBeforeUnmount(() => {
    cleanup()
  })
}

/** Let the user drag `target` as a new node of the given type. */
export const useNodeTypeDraggable = (target: Ref<HTMLElement | null>, type: () => string) =>
  useLifecycle(() => {
    const element = target.value
    if (!element) return noop
    return draggable({
      element,
      getInitialData: () => ({ [NODE_TYPE]: type() })
    })
  })

/** Register `target` as a drop target for element drags. */
export const useDropTarget = (
  target: Ref<HTMLElement | null>,
  handlers: Pick<DropTargetOptions, 'canDrop' | 'onDragEnter' | 'onDragLeave' | 'onDrop'>
) =>
  useLifecycle(() => {
    const element = target.value
    if (!element) return noop
    return dropTargetForElements({ element, ...handlers })
  })

/** The node type carried by a drag, if any. */
export const carriedNodeType = ({ data }: { data: DragData }): string | undefined =>
  typeof data[NODE_TYPE] === 'string' ? data[NODE_TYPE] : undefined
