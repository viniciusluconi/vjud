import { queryOptions } from '@tanstack/react-query'

import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type { Filters, View } from '@/api/types/atendimento'
import { useScreenQuery } from '@/api/useScreenQuery'
import { useCan } from '@/session/store'

// The saved views: the person's own and the ones the office shares.

const OWN = '/api/v1/views/me'

const viewsKey = ['visualizacoes'] as const

/** Needs `view:manage`. */
export const ownViewsQuery = queryOptions({
  queryKey: [...viewsKey, 'minhas'],
  queryFn: ({ signal }) => api.get<View[]>(OWN, { signal })
})

const sharedViewsQuery = queryOptions({
  queryKey: [...viewsKey, 'compartilhadas'],
  queryFn: ({ signal }) => api.get<View[]>('/api/v1/views/shared', { signal })
})

/** useViews gives the views the person may open. Whether they may have their own is another permission. */
export function useViews() {
  const canRead = useCan('conversations:read')
  const canManage = useCan('view:manage') && canRead
  const own = useScreenQuery({ ...ownViewsQuery, enabled: canManage })
  const shared = useScreenQuery({ ...sharedViewsQuery, enabled: canRead })
  return { canManage, own, shared }
}

/** saveView changes a view, or creates one when there is no id. */
export async function saveView(id: number | undefined, view: { name: string; filters: Filters }) {
  const saved = id ? await api.put<View>(`${OWN}/${id}`, view) : await api.post<View>(OWN, view)
  queryClient.setQueryData(
    ownViewsQuery.queryKey,
    (views) => views && [...views.filter((item) => item.id !== saved.id), saved].sort(byName)
  )
  return saved
}

export async function deleteView(id: number) {
  await api.delete(`${OWN}/${id}`)
  queryClient.setQueryData(ownViewsQuery.queryKey, (views) =>
    views?.filter((view) => view.id !== id)
  )
}

const byName = (a: View, b: View) => a.name.localeCompare(b.name, 'pt-BR')
