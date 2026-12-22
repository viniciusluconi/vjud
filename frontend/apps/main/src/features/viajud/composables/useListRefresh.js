import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '@main/api/viajud'
import { useViajudStore } from '@main/stores/viajud'
import { useViajudToast } from './useViajudToast'

/** useListRefresh asks the server to read the lists at the courts again; the events tell the progress. */
export function useListRefresh() {
  const { t } = useI18n()
  const store = useViajudStore()
  const toast = useViajudToast()
  const asking = ref(false)

  const ask = async (body, tell) => {
    if (asking.value) return
    asking.value = true
    try {
      const { data } = await api.refreshLists(body)
      tell(data.data)
    } catch (error) {
      toast.error(error)
    } finally {
      asking.value = false
    }
  }

  const refreshSystem = (id) =>
    ask({ sistemas: store.originsOf(id) }, ({ iniciados }) =>
      toast.info(
        iniciados?.length
          ? t('viajud.toast.readingList', { system: store.nameOf(id) })
          : t('viajud.toast.alreadyReading')
      )
    )

  // One order for all: the server reads one list at a time.
  const refreshAll = () =>
    ask({ todas: true }, ({ situacao }) => {
      const states = Object.values(situacao || {})
      const stopped = states.filter((state) => state === 'login_suspenso').length
      if (states.length && states.length === stopped) toast.error(t('viajud.toast.loginsStopped'))
      else if (stopped) toast.warning(t('viajud.toast.readingSome', { count: stopped }, stopped))
      else toast.info(t('viajud.toast.readingAll'))
    })

  return { asking, refreshSystem, refreshAll }
}
