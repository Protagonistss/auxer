import { onBeforeUnmount, onMounted, type Ref } from 'vue'

const MIME_TYPE = 'application/x-auxer-node-type'
const noop = () => {}

/**
 * Fallback holder for the in-flight drag type: browsers hide `dataTransfer.getData()` during
 * `dragenter`/`dragover` for security, so keeping the active in-page type lets drop targets
 * validate hover feedback accurately.
 */
let activeDragType: string | null = null

export interface NodeDropHandlers {
  canDrop: (type: string) => boolean
  onDragEnter?: () => void
  onDragLeave?: () => void
  onDrop: (payload: { type: string; clientX: number; clientY: number }) => void
}

/** Make `target` draggable as a new node of the given type using native HTML5 drag-and-drop. */
export const useNodeTypeDraggable = (target: Ref<HTMLElement | null>, type: () => string): void => {
  let cleanup = noop

  onMounted(() => {
    const element = target.value
    if (!element) return

    element.draggable = true

    const onDragStart = (event: DragEvent) => {
      const nodeType = type()
      activeDragType = nodeType
      element.dataset.auxerDragging = 'true'
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'copy'
        event.dataTransfer.setData(MIME_TYPE, nodeType)
        event.dataTransfer.setData('text/plain', nodeType)
      }
    }

    const onDragEnd = () => {
      activeDragType = null
      delete element.dataset.auxerDragging
    }

    element.addEventListener('dragstart', onDragStart)
    element.addEventListener('dragend', onDragEnd)
    cleanup = () => {
      element.removeEventListener('dragstart', onDragStart)
      element.removeEventListener('dragend', onDragEnd)
    }
  })

  onBeforeUnmount(() => cleanup())
}

const draggedTypeOf = (event: DragEvent): string | null => {
  if (activeDragType) return activeDragType
  const raw = event.dataTransfer?.getData(MIME_TYPE)
  return raw || null
}

/** Register `target` as a native HTML5 drop target for palette node drags. */
export const useNodeDropTarget = (
  target: Ref<HTMLElement | null>,
  handlers: NodeDropHandlers
): void => {
  let cleanup = noop

  const onDragOver = (event: DragEvent) => {
    const nodeType = draggedTypeOf(event)
    if (!nodeType || !handlers.canDrop(nodeType)) return
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  }

  onMounted(() => {
    const element = target.value
    if (!element) return

    let depth = 0

    const onDragEnter = (event: DragEvent) => {
      const nodeType = draggedTypeOf(event)
      if (!nodeType || !handlers.canDrop(nodeType)) return
      event.preventDefault()
      depth++
      if (depth === 1) handlers.onDragEnter?.()
    }

    const onDragLeave = () => {
      if (depth === 0) return
      depth--
      if (depth === 0) handlers.onDragLeave?.()
    }

    const onDrop = (event: DragEvent) => {
      depth = 0
      handlers.onDragLeave?.()
      const nodeType = draggedTypeOf(event)
      activeDragType = null
      if (!nodeType || !handlers.canDrop(nodeType)) return
      event.preventDefault()
      handlers.onDrop({
        type: nodeType,
        clientX: event.clientX,
        clientY: event.clientY
      })
    }

    element.addEventListener('dragenter', onDragEnter)
    element.addEventListener('dragover', onDragOver)
    element.addEventListener('dragleave', onDragLeave)
    element.addEventListener('drop', onDrop)
    cleanup = () => {
      element.removeEventListener('dragenter', onDragEnter)
      element.removeEventListener('dragover', onDragOver)
      element.removeEventListener('dragleave', onDragLeave)
      element.removeEventListener('drop', onDrop)
    }
  })

  onBeforeUnmount(() => cleanup())
}
