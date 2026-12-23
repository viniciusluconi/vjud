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
  /** Something of it is on its way, or no longer. */
  onSending: (sending: boolean) => void
  onDoubt: (doubt: Doubt | null) => void
  /** Whether the draft still is the one that left with this doubt: another may have been begun meanwhile. */
  isStill: (doubt: Doubt) => boolean
  /** `sent` is the doubt it left with. */
  onCreated: (uuid: UUID, sent: Doubt) => void | Promise<void>
}

/**
 * useSending creates the conversation, once. After an answer that never came, the next step is always to look
 * for the conversation, and only the person decides to send another time.
 */
export function useSending<Doubt>({
  doubt,
  find,
  repeats,
  onSending,
  onDoubt,
  isStill,
  onCreated
}: Options<Doubt>) {
  const [work, setWork] = useState<'checking' | 'sending'>()

  const run = async (name: 'checking' | 'sending', task: () => Promise<void>) => {
    setWork(name)
    onSending(true)
    try {
      await task()
    } catch (error) {
      toast.error(error)
    } finally {
      setWork(undefined)
      onSending(false)
    }
  }

  const look = async () => {
    const uuid =
      doubt &&
      (await find(doubt).catch((error) => {
        if (isOffline(error)) throw error
      }))
    if (!uuid || !doubt) return false
    toast.info(t('app.newConversation.found'))
    await onCreated(uuid, doubt)
    return true
  }

  const check = () =>
    run('checking', async () => {
      if (!(await look())) toast.info(t('app.newConversation.notFound'))
    })

  /**
   * `prepare` gives what to send, and what to look for if this answer is lost too. Nothing when it cannot go after
   * all.
   */
  const send = (prepare: () => Promise<{ body: NewConversationBody; doubt: Doubt } | undefined>) =>
    run('sending', async () => {
      const ready = await prepare()
      if (!ready) return
      const { body, doubt: next } = ready
      if (doubt && (await look())) return
      if (doubt && repeats) {
        const sure = await confirm({
          title: t('app.newConversation.doubtTitle'),
          description: t('app.newConversation.doubtDescription'),
          action: t('app.action.sendAgain')
        })
        if (!sure) return
      }
      // From here on it is in doubt: the form, or the app, may be closed before the answer.
      onDoubt(next)
      try {
        await onCreated(await createConversation(body, () => find(next)), next)
      } catch (error) {
        const existing = isApiError(error)
          ? (error.data as { conversation_uuid?: UUID } | null | undefined)?.conversation_uuid
          : undefined
        if (existing) {
          toast.error(error)
          await onCreated(existing, next)
        } else {
          if (!isUncertain(error) && isStill(next)) onDoubt(doubt)
          throw error
        }
      }
    })

  return {
    sending: work !== undefined,
    /** Looks for what was sent before. Without it, nothing is in doubt. */
    check: doubt && work !== 'sending' ? check : undefined,
    send
  }
}
