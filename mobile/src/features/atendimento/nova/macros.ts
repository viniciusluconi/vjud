import { queryOptions } from '@tanstack/react-query'

import { api } from '@/api/client'
import type { MacroCompact } from '@/api/types/atendimento'
import { can } from '@/session/store'

const PERMISSIONS: Record<string, string> = {
  assign_team: 'conversations:update_team_assignee',
  assign_user: 'conversations:update_user_assignee',
  set_priority: 'conversations:update_priority',
  add_tags: 'conversations:update_tags',
  set_tags: 'conversations:update_tags',
  remove_tags: 'conversations:update_tags'
}

/**
 * startingMacrosQuery finds the macros made for beginning a conversation, without what the person may not do.
 * The server sends the thirty most used.
 */
export const startingMacrosQuery = (term: string) =>
  queryOptions({
    queryKey: ['macros', 'starting_conversation', term],
    queryFn: async ({ signal }) => {
      const macros = await api.get<MacroCompact[]>('/api/v1/macros/search', {
        query: { view: 'starting_conversation', q: term || undefined },
        signal
      })
      return macros
        .map((macro) => ({
          ...macro,
          actions: (macro.actions ?? []).filter(({ type }) => can(PERMISSIONS[type] ?? ''))
        }))
        .filter((macro) => macro.has_message_content || macro.actions.length > 0)
    },
    staleTime: 30_000
  })
