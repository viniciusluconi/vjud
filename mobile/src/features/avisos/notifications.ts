import { infiniteQueryOptions, type InfiniteData } from '@tanstack/react-query'
import type { Href } from 'expo-router'

import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type { IconName } from '@/icons/Icon'
import { routeOfWebPath, routes } from '@/navigation/routes'
import type { ColorName } from '@/theme'
import { toast } from '@/ui/toast'
import { noticesKey, statsQuery } from './unread'

/** GET /notifications. The server writes the title and the body. */
export interface AppNotification {
  id: number
  created_at: string
  notification_type: string
  title: string
  body: string | null
  is_read: boolean
  conversation_uuid: string | null
  message_uuid: string | null
  /** Of a court notice: the web's page of that court. */
  meta: { url?: string } | null
}

interface Page {
  items: AppNotification[]
  /** It came full, so there may be another. */
  full: boolean
}

const BASE = '/api/v1/notifications'
const PAGE_SIZE = 30

export const notificationsQuery = infiniteQueryOptions({
  queryKey: [...noticesKey, 'lista'],
  queryFn: async ({ pageParam, signal }): Promise<Page> => {
    const items = await api.get<AppNotification[] | null>(BASE, {
      query: { limit: PAGE_SIZE, offset: pageParam },
      signal
    })
    return { items: items ?? [], full: items?.length === PAGE_SIZE }
  },
  initialPageParam: 0,
  getNextPageParam: (last, pages) =>
    last.full ? pages.reduce((total, { items }) => total + items.length, 0) : undefined
})

/** notificationsOf joins the pages. One that arrived between two readings may be in both. */
export const notificationsOf = (data: InfiniteData<Page> | undefined) => [
  ...new Map(data?.pages.flatMap(({ items }) => items).map((item) => [item.id, item])).values()
]

// ---------------------------------------------------------------- what the person does

type Edit = (item: AppNotification) => AppNotification | null

/**
 * change shows the result at once and then asks the server. When the server refuses, or does not answer, what
 * was shown is taken back. In any case the list is read again: another may have arrived meanwhile.
 */
async function change(edit: Edit, request: () => Promise<unknown>, all = false) {
  await queryClient.cancelQueries({ queryKey: noticesKey })
  const list = queryClient.getQueryData(notificationsQuery.queryKey)
  const stats = queryClient.getQueryData(statsQuery.queryKey)

  let read = 0
  const pages = list?.pages.map(({ items, full }) => ({
    full,
    items: items.flatMap((item) => {
      const edited = edit(item)
      if (!item.is_read && (!edited || edited.is_read)) read++
      return edited ?? []
    })
  }))
  if (list && pages) queryClient.setQueryData(notificationsQuery.queryKey, { ...list, pages })
  if (stats) {
    // Of all, there are also the ones that were not loaded.
    const unread = all ? 0 : Math.max(0, stats.unread_count - read)
    queryClient.setQueryData(statsQuery.queryKey, { ...stats, unread_count: unread })
  }
  try {
    await request()
  } catch (error) {
    queryClient.setQueryData(notificationsQuery.queryKey, list)
    queryClient.setQueryData(statsQuery.queryKey, stats)
    toast.error(error)
  }
  // The next page may be on its way: it is not interrupted.
  await queryClient.invalidateQueries({ queryKey: noticesKey }, { cancelRefetch: false })
}

const asRead = (item: AppNotification) => ({ ...item, is_read: true })

export const markRead = (id: number) =>
  change(
    (item) => (item.id === id ? asRead(item) : item),
    () => api.put(`${BASE}/${id}/read`)
  )

export const markAllRead = () => change(asRead, () => api.put(`${BASE}/read-all`), true)

export const remove = (id: number) =>
  change(
    (item) => (item.id === id ? null : item),
    () => api.delete(`${BASE}/${id}`)
  )

export const removeAll = () =>
  change(
    () => null,
    () => api.delete(BASE),
    true
  )

// ---------------------------------------------------------------- how each kind looks and what it opens

interface Look {
  icon: IconName
  color: ColorName
}

const LOOKS: Record<string, Look> = {
  mention: { icon: 'alternate-email-rounded', color: 'primary' },
  assignment: { icon: 'person-add-outline-rounded', color: 'accentForeground' },
  new_reply: { icon: 'chat-bubble-outline-rounded', color: 'primary' },
  new_reply_participating: { icon: 'chat-bubble-outline-rounded', color: 'primary' },
  conversation_reopened: { icon: 'replay-rounded', color: 'accentForeground' },
  court_notice: { icon: 'gavel-rounded', color: 'primary' }
}

export function lookOf(type: string): Look {
  if (type.startsWith('sla_')) {
    return {
      icon: type.endsWith('_breach') ? 'error-outline-rounded' : 'warning-outline-rounded',
      color: 'destructive'
    }
  }
  return LOOKS[type] ?? { icon: 'notifications-outline-rounded', color: 'mutedForeground' }
}

/** targetOf is the screen of what a notification is about: a court's list, or a message of a conversation. */
export function targetOf(item: AppNotification): Href | null {
  if (item.notification_type === 'court_notice') return routeOfWebPath(item.meta?.url ?? '')
  // Live, an absent id comes as an empty text.
  return item.conversation_uuid
    ? routes.conversation(item.conversation_uuid, item.message_uuid || undefined)
    : null
}
