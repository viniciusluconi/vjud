import { useRouter, type Href } from 'expo-router'
import { useEffect, useRef } from 'react'

import type { UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { toast } from '@/ui/toast'

/**
 * useOpenCreated puts the conversation that was created in the place of the screen that asked for it. `leave` goes
 * there in the way of that screen.
 */
export function useOpenCreated(leave: (route: Href) => void) {
  const router = useRouter()
  const here = useRef(true)
  useEffect(
    () => () => {
      here.current = false
    },
    []
  )
  return (conversation: UUID) => {
    const route = routes.conversation(conversation)
    if (here.current) return leave(route)
    // The person closed it while it was being sent, and is somewhere else now.
    toast.success(t('app.newConversation.created'), {
      label: t('globals.messages.openConversation'),
      onPress: () => router.navigate(route)
    })
  }
}
