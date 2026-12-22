import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useViajudActions } from '../composables/useViajudActions'
import { errorMessage, useViajudToast } from '../composables/useViajudToast'

/**
 * useWaiver runs a waiver dialog: reads the preview, sends the confirmed order and, when it fails,
 * tells to check the case instead of offering to try again, since the order may have arrived.
 *
 * @param {{ checking: string, preview: () => Promise, close: () => void }} options
 */
export function useWaiver({ checking, preview: readPreview, close }) {
  const { t } = useI18n()
  const toast = useViajudToast()
  const { refresh } = useViajudActions()
  const preview = ref(null)
  const loading = ref(checking)
  const error = ref('')
  const clientChecked = ref(false)
  const sending = ref(false)
  let closed = false
  onBeforeUnmount(() => (closed = true))

  onMounted(async () => {
    try {
      preview.value = (await readPreview()).data.data
      // Not possible now: the reason takes the place of the form.
      if (preview.value.motivo) error.value = preview.value.motivo
    } catch (failure) {
      error.value = errorMessage(failure)
    } finally {
      loading.value = ''
    }
  })

  const send = async (order) => {
    if (sending.value) return
    sending.value = true
    try {
      await order()
      toast.success(t('viajud.waiver.queued'))
      if (!closed) close()
    } catch (failure) {
      const message = `${errorMessage(failure)} ${t('viajud.waiver.checkBeforeRetry')}`
      if (closed) toast.error(message)
      else {
        preview.value = null
        error.value = message
      }
    } finally {
      sending.value = false
      refresh()
    }
  }

  return { preview, loading, error, clientChecked, sending, send }
}
