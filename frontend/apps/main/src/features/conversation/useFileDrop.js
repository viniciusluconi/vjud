import { onBeforeUnmount, onMounted, ref } from 'vue'

// Whether a drag carries files from the computer, rather than text or a link from the page.
export const isFileDrag = (event) => Array.from(event?.dataTransfer?.types || []).includes('Files')

/**
 * createFileDropZone tracks files dragged over an element, as WhatsApp Web's conversation does:
 * isDragging turns on while files are over it, and dropping hands them to onDrop.
 * Moving between the element's own children fires an enter for the new child before a leave for
 * the old one, so a count of open enters only reaches zero when the drag leaves the element.
 *
 * @param {{ enabled?: () => boolean, onDrop: (files: File[]) => void }} options
 */
export function createFileDropZone({ enabled = () => true, onDrop }) {
  const isDragging = ref(false)
  let depth = 0

  const reset = () => {
    depth = 0
    isDragging.value = false
  }

  const dragenter = (event) => {
    if (!enabled() || !isFileDrag(event)) return
    event.preventDefault()
    depth++
    isDragging.value = true
  }

  const dragover = (event) => {
    if (!isDragging.value) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }

  const dragleave = (event) => {
    if (!isDragging.value) return
    // A leave towards somewhere outside the element ends the drag even if an enter went unpaired.
    const into = event.relatedTarget
    if (into && !event.currentTarget?.contains?.(into)) {
      reset()
      return
    }
    depth = Math.max(0, depth - 1)
    if (depth === 0) reset()
  }

  const drop = (event) => {
    if (!isDragging.value) return
    event.preventDefault()
    reset()
    const files = Array.from(event.dataTransfer?.files || [])
    if (files.length > 0) onDrop(files)
  }

  // Dropped anywhere else on the page, a file would replace the app in the tab, so the drop is
  // refused there. A file input keeps its own drop.
  const guardPage = (event) => {
    if (event.defaultPrevented || !isFileDrag(event)) return
    if (event.target?.closest?.('input[type="file"]')) return
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'none'
  }

  // A drop or a cancelled drag anywhere ends any drag still shown.
  const endDrag = () => reset()

  return {
    isDragging,
    handlers: { dragenter, dragover, dragleave, drop },
    guardPage,
    endDrag
  }
}

// useFileDrop is createFileDropZone for a component: the page guard lives as long as the component.
export function useFileDrop(options) {
  const zone = createFileDropZone(options)
  onMounted(() => {
    window.addEventListener('dragover', zone.guardPage)
    window.addEventListener('drop', zone.guardPage)
    // Bubbling, so the zone's own drop is handled before the drag is cleared.
    window.addEventListener('drop', zone.endDrag)
    window.addEventListener('dragend', zone.endDrag)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('dragover', zone.guardPage)
    window.removeEventListener('drop', zone.guardPage)
    window.removeEventListener('drop', zone.endDrag)
    window.removeEventListener('dragend', zone.endDrag)
  })
  return zone
}
