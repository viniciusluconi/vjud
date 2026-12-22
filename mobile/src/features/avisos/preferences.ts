import { queryOptions } from '@tanstack/react-query'

import { api } from '@/api/client'
import { isUncertain } from '@/api/errors'
import { queryClient } from '@/api/queries'
import { t, type TextKey } from '@/i18n'
import { toast } from '@/ui/toast'

export type Channel = 'in_app' | 'push' | 'email'

interface Preference {
  notification_type: string
  channel: Channel
  enabled: boolean
}

interface Preferences {
  preferences: Preference[]
  /** The office has e-mail notifications set up. */
  email_enabled: boolean
}

const PATH = '/api/v1/notifications/preferences'

export const preferencesQuery = queryOptions({
  queryKey: ['preferencias-de-aviso'],
  queryFn: ({ signal }) => api.get<Preferences>(PATH, { signal })
})

interface Group {
  title: string
  /** Who does not have it never receives these. */
  permission: string
  kinds: Record<string, TextKey>
}

export const GROUPS: Group[] = [
  {
    title: t('viajud.title'),
    permission: 'viajud:read',
    kinds: { court_notice: 'notification.type.courtNotice' }
  },
  {
    title: t('globals.terms.conversation', 2),
    permission: 'conversations:read',
    kinds: {
      assignment: 'notification.type.assignment',
      mention: 'notification.type.mention',
      conversation_reopened: 'notification.type.conversationReopened',
      new_reply: 'notification.type.newReply',
      new_reply_participating: 'notification.type.newReplyParticipating'
    }
  },
  {
    title: t('globals.terms.sla'),
    permission: 'conversations:read',
    kinds: {
      sla_first_response_warning: 'notification.type.slaFirstResponseWarning',
      sla_first_response_breach: 'notification.type.slaFirstResponseBreach',
      sla_next_response_warning: 'notification.type.slaNextResponseWarning',
      sla_next_response_breach: 'notification.type.slaNextResponseBreach',
      sla_resolution_warning: 'notification.type.slaResolutionWarning',
      sla_resolution_breach: 'notification.type.slaResolutionBreach'
    }
  }
]

export const isOn = ({ preferences }: Preferences, kind: string, channel: Channel) =>
  preferences.some(
    (item) => item.notification_type === kind && item.channel === channel && item.enabled
  )

/** setPreference turns one channel of a kind on or off at once, and takes it back if the server refuses. */
export async function setPreference(kind: string, channel: Channel, enabled: boolean) {
  const show = (value: boolean) =>
    queryClient.setQueryData(
      preferencesQuery.queryKey,
      (data) =>
        data && {
          ...data,
          preferences: data.preferences.map((item) =>
            item.notification_type === kind && item.channel === channel
              ? { ...item, enabled: value }
              : item
          )
        }
    )
  show(enabled)
  try {
    await api.put(PATH, [{ notification_type: kind, channel, enabled }])
    toast.success(t('globals.messages.savedSuccessfully'))
  } catch (error) {
    show(!enabled)
    toast.error(error)
    if (isUncertain(error)) {
      await queryClient.invalidateQueries({ queryKey: preferencesQuery.queryKey })
    }
  }
}
