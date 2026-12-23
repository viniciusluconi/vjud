import { queryOptions, useQuery } from '@tanstack/react-query'
import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'

import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import { events } from '@/realtime/events'

// The person's notifications: every query under this key is read again when one arrives.
export const noticesKey = ['avisos'] as const

export const statsQuery = queryOptions({
  queryKey: [...noticesKey, 'contagem'],
  queryFn: ({ signal }) =>
    api.get<{ unread_count: number; total_count: number }>('/api/v1/notifications/stats', {
      signal
    }),
  staleTime: 60_000
})

/** useUnreadCount is how many notifications were not read, as in the web's bell. */
export const useUnreadCount = () => useQuery(statsQuery).data?.unread_count ?? 0

/**
 * setAppBadge puts the number on the app's icon. When the last one was read, here or on the computer, they leave
 * the iPhone's own list too. One that was never counted stays there: it came only to the iPhone, by choice.
 */
export async function setAppBadge(count: number) {
  if (Platform.OS !== 'ios') return
  try {
    const before = await Notifications.getBadgeCountAsync()
    await Notifications.setBadgeCountAsync(count)
    if (before && !count) await Notifications.dismissAllNotificationsAsync()
  } catch {
    // The number is only a help.
  }
}

/** watchUnread keeps the count, and the number on the app's icon, up to date while signed in. */
export function watchUnread() {
  const reload = () => void queryClient.invalidateQueries({ queryKey: noticesKey })
  const cache = queryClient.getQueryCache().subscribe((event) => {
    // While it is being read again there is only the old number, from before the one that just arrived.
    if (event.type !== 'updated' || event.action.type !== 'success') return
    if (event.query.queryHash !== JSON.stringify(statsQuery.queryKey)) return
    void setAppBadge((event.query.state.data as { unread_count: number }).unread_count)
  })
  events.on('new_notification', reload)
  events.on('conversation_read', reload)
  events.on('reconnected', reload)
  return () => {
    cache()
    events.off('new_notification', reload)
    events.off('conversation_read', reload)
    events.off('reconnected', reload)
  }
}
