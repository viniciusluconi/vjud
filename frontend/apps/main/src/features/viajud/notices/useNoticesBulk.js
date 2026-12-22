import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '@main/api/viajud'
import { useViajudStore } from '@main/stores/viajud'
import { useViajudActions } from '../composables/useViajudActions'
import { useViajudToast } from '../composables/useViajudToast'

/** useNoticesBulk does one action on the selected cases of a list. */
export function useNoticesBulk({ clear }) {
  const { t } = useI18n()
  const store = useViajudStore()
  const actions = useViajudActions()
  const toast = useViajudToast()
  const busy = ref(false)

  const process = async (ids, mode) => {
    const { enfileirados, bloqueados, ignorados } = await actions.processCases(ids, mode)
    const parts = [t('viajud.toast.queued', { count: enfileirados.length }, enfileirados.length)]
    if (bloqueados.length) parts.push(t('viajud.toast.withOthers', { count: bloqueados.length }))
    if (ignorados.length) parts.push(t('viajud.toast.running', { count: ignorados.length }))
    toast[enfileirados.length ? 'success' : 'warning'](parts.join(' '))
    clear()
  }

  // One by one: each case may have changed hands since the list was drawn.
  const changeOwners = async (items, action) => {
    const owner = action === 'reservar' ? null : store.agent.userId
    const targets = items.filter((item) => (item.bloqueado_por ?? null) === owner)
    let done = 0
    for (const item of targets) {
      try {
        await (action === 'reservar'
          ? api.takeCase(item.id, owner)
          : api.releaseCase(item.id, owner))
        done++
      } catch {
        // Counted below as not done; the refreshed list shows who holds it.
      }
    }
    const key = action === 'reservar' ? 'viajud.toast.reservedMany' : 'viajud.toast.releasedMany'
    toast[done === targets.length ? 'success' : 'warning'](t(key, { done, total: targets.length }))
    clear()
  }

  const runBulk = async (action, items) => {
    if (busy.value || !items.length) return
    const ids = items.map((item) => item.id)
    if (action === 'protocolar') {
      // The review shows why each case left out is not sent.
      actions.file(ids, items[0].sistema)
      return
    }
    busy.value = true
    try {
      if (action === 'zip') await actions.downloadZip(ids)
      else if (action === 'reservar' || action === 'liberar') await changeOwners(items, action)
      else await process(ids, action)
      if (action !== 'zip') actions.refresh()
    } catch (error) {
      toast.error(error)
    } finally {
      busy.value = false
    }
  }

  return { busy, runBulk }
}
