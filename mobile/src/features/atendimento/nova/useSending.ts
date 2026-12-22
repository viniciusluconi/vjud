import { useState } from 'react'

import { isApiError, isOffline, isUncertain } from '@/api/errors'
import type { UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { confirm } from '@/ui/menus'
import { toast } from '@/ui/toast'
import { createConversation, type NewConversationBody } from './create'

interface Options<Doubt> {
  /** What was sent before and had no answer. */
  doubt: Doubt | null
  find: (doubt: Doubt) => Promise<UUID | undefined>
  /** Sending again would make a second conversation, instead of being refused by the server. */
  repeats: boolean
  onDoubt: (doubt: Doubt) => void
  onCreated: (uuid: UUID) => void | Promise<void>
}

/**
 * useSending creates the conversation, once. After an answer that never came, the next step is always to look
 * for the conversation, and only the person decides to send another time.
 */
export function useSending<Doubt>({ doubt, find, repeats, onDoubt, onCreated }: Options<Doubt>) {
  const [sending, setSending] = useState(false)

  const work = async (task: () => Promise<void>) => {
    setSending(true)
    try {
      await task()
    } catch (error) {
      toast.error(error)
    } finally {
      setSending(false)
    }
  }

  const look = async () => {
    const uuid =
      doubt &&
      (await find(doubt).catch((error) => {
        if (isOffline(error)) throw error
      }))
    if (!uuid) return false
    toast.info(t('app.newConversation.found'))
    await onCreated(uuid)
    return true
  }

  const check = () =>
    work(async () => {
      if (!(await look())) toast.info(t('app.newConversation.notFound'))
    })

  /** `next` is what to look for if this answer is lost too. */
  const send = (body: NewConversationBody, next: Doubt) =>
    work(async () => {
      if (doubt && (await look())) return
      if (doubt && repeats) {
        const sure = await confirm({
          title: t('app.newConversation.doubtTitle'),
          description: t('app.newConversation.doubtDescription'),
          action: t('app.newConversation.doubtAction')
        })
        if (!sure) return
      }
      try {
        await onCreated(await createConversation(body, () => find(next)))
      } catch (error) {
        const existing = isApiError(error)
          ? (error.data as { conversation_uuid?: UUID } | null | undefined)?.conversation_uuid
          : undefined
        if (existing) {
          toast.error(error)
          await onCreated(existing)
        } else {
          if (isUncertain(error)) onDoubt(next)
          throw error
        }
      }
    })

  return { sending, check, send }
}
