import { handleHTTPError } from '@shared-ui/utils/http.js'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { useEmitter } from '@main/composables/useEmitter'

/** useViajudToast shows results and errors the way the other screens do. */
export function useViajudToast() {
  const emitter = useEmitter()
  const show = (description, variant) =>
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { description, ...(variant ? { variant } : {}) })
  return {
    success: (description) => show(description),
    info: (description) => show(description, 'info'),
    warning: (description) => show(description, 'warning'),
    error: (error) =>
      show(typeof error === 'string' ? error : handleHTTPError(error).message, 'destructive')
  }
}

export const errorMessage = (error) => handleHTTPError(error).message
