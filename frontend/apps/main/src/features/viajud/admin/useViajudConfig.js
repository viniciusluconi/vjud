import { onMounted, ref } from 'vue'
import api from '@main/api/viajud'
import { useViajudStore } from '@main/stores/viajud'
import { errorMessage } from '../composables/useViajudToast'

/** useViajudConfig loads the settings and the state of each court for the admin pages. */
export function useViajudConfig() {
  const store = useViajudStore()
  const config = ref(null)
  const error = ref('')
  const loading = ref(true)

  const load = async () => {
    loading.value = true
    try {
      const [{ data }] = await Promise.all([api.getConfig(), store.fetchState()])
      config.value = data.data
      error.value = ''
    } catch (failure) {
      error.value = errorMessage(failure)
    } finally {
      loading.value = false
    }
  }
  onMounted(load)
  return { config, error, loading, load }
}
