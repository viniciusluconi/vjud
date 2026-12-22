import { useState } from 'react'

import { viajudApi } from '@/api/viajud'
import { t } from '@/i18n'
import { toast } from '@/ui/toast'
import { useCourts } from './courts'
import { refreshViajud } from './live'

/** useListRefresh asks the server to read the lists at the courts again. */
export function useListRefresh() {
  const { originsOf, nameOf } = useCourts()
  const [asking, setAsking] = useState(false)

  const ask = async (order: () => Promise<void>) => {
    if (asking) return
    setAsking(true)
    try {
      await order()
    } catch (error) {
      toast.error(error)
    } finally {
      setAsking(false)
      // No event says that a reading began: the screen asks, and then follows it until the end.
      refreshViajud()
    }
  }

  return {
    asking,
    refreshSystem: (id: string) =>
      ask(async () => {
        const { iniciados } = await viajudApi.refreshLists({ sistemas: originsOf(id) })
        toast.info(
          iniciados?.length
            ? t('viajud.toast.readingList', { system: nameOf(id) })
            : t('viajud.toast.alreadyReading')
        )
      }),
    /** One order for all: the server reads one list at a time. */
    refreshAll: () =>
      ask(async () => {
        const { situacao } = await viajudApi.refreshLists({ todas: true })
        const states = Object.values(situacao ?? {})
        const stopped = states.filter((state) => state === 'login_suspenso').length
        if (states.length && states.length === stopped) toast.error(t('viajud.toast.loginsStopped'))
        else if (stopped) {
          toast.warning(t('viajud.toast.readingSome', { count: stopped }, stopped))
        } else toast.info(t('viajud.toast.readingAll'))
      })
  }
}
