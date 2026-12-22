import { usePreventRemove } from 'expo-router'
import { useState } from 'react'

import { t } from '@/i18n'
import { confirm } from '@/ui/menus'

/**
 * useUnsaved asks before a form with something typed is closed, by its button or by the gesture. It gives back
 * how to leave without asking, for when it was saved.
 */
export function useUnsaved(changed: boolean) {
  const [done, setDone] = useState(false)
  const release = usePreventRemove(changed && !done, async ({ repeat }) => {
    const sure = await confirm({
      title: t('app.contact.discardTitle'),
      action: t('conversation.media.discard'),
      cancel: t('app.contact.keepEditing'),
      variant: 'destructive'
    })
    if (!sure) return
    setDone(true)
    repeat()
  })
  return () => {
    setDone(true)
    release()
  }
}
