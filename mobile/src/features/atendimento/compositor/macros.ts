import { queryOptions } from '@tanstack/react-query'

import { api, currentConnection, readEnvelope, send } from '@/api/client'
import { queryClient } from '@/api/queries'
import type { Macro, MacroCompact, RuleAction, UUID } from '@/api/types/atendimento'
import { t, tAny } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { can } from '@/session/store'
import { toast } from '@/ui/toast'
import { foldText } from '@web/viajud/text'
import { priorityLabel } from '../labels'
import type { Kind, StagedMacro } from './drafts'

// A macro is a ready message, things to do to the conversation, or both. With a message it is also a quick
// reply: "/" and its name bring it to the field.

const PERMISSIONS: Record<string, string> = {
  assign_team: 'conversations:update_team_assignee',
  assign_user: 'conversations:update_user_assignee',
  set_priority: 'conversations:update_priority',
  add_tags: 'conversations:update_tags',
  set_tags: 'conversations:update_tags',
  remove_tags: 'conversations:update_tags'
}

/** The server sends at most this many, the most used first. */
const LIMIT = 30

/**
 * macrosQuery finds the macros for what is being written. With no term it brings them all, unless there are
 * more than the server sends at once.
 */
export const macrosQuery = (kind: Kind, term = '') =>
  queryOptions({
    queryKey: ['macros', kind, term],
    queryFn: async ({ signal }) => {
      const macros = await api.get<MacroCompact[]>('/api/v1/macros/search', {
        query: {
          view: kind === 'reply' ? 'replying' : 'adding_private_note',
          q: term || undefined
        },
        signal
      })
      return { macros: usable(macros), complete: macros.length < LIMIT }
    },
    staleTime: 30_000
  })

/** Without what the person may not do, and without what the server no longer does: changing the status. */
const usable = (macros: MacroCompact[]) =>
  macros
    .map((macro) => ({
      ...macro,
      actions: (macro.actions ?? []).filter(
        ({ type }) => PERMISSIONS[type] !== undefined && can(PERMISSIONS[type])
      )
    }))
    .filter((macro) => macro.actions.length > 0 || macro.has_message_content)

/**
 * macroTextQuery is a macro's message, in HTML. It is brought to the end even when the list that asked for it
 * closes: it may have been chosen.
 */
export const macroTextQuery = (id: number) =>
  queryOptions({
    queryKey: ['macro', id],
    queryFn: async () => (await api.get<Macro>(`/api/v1/macros/${id}`)).message_content ?? '',
    staleTime: 5 * 60_000
  })

/** shortcutOf is what is typed after "/": some are already named "/acordo". */
export const shortcutOf = ({ name }: Pick<MacroCompact, 'name'>) => name.trim().replace(/^\/+/, '')

/** filterReplies narrows the list by what was typed. The names that begin with it come first. */
export function filterReplies<T extends Pick<MacroCompact, 'name'>>(replies: T[], typed: string) {
  const term = foldText(typed.trim().replace(/^\/+/, ''))
  if (!term) return replies
  const names = new Map(replies.map((reply) => [reply, foldText(shortcutOf(reply))]))
  return [
    ...replies.filter((reply) => names.get(reply)!.startsWith(term)),
    ...replies.filter((reply) => names.get(reply)!.indexOf(term) > 0)
  ]
}

/** findReplies lists the quick replies for what comes after "/". */
export async function findReplies(kind: Kind, typed: string) {
  const all = await queryClient.fetchQuery(macrosQuery(kind))
  const found =
    all.complete || !typed.trim() ? all : await queryClient.fetchQuery(macrosQuery(kind, typed))
  return filterReplies(
    found.macros.filter((macro) => macro.has_message_content),
    typed
  )
}

// ---------------------------------------------------------------- actions

const ACTIONS: Record<string, { icon: IconName; label: string }> = {
  assign_team: { icon: 'group-outline-rounded', label: 'actions.assignTeam' },
  assign_user: { icon: 'person-outline-rounded', label: 'actions.assignAgent' },
  set_priority: { icon: 'flag-outline-rounded', label: 'actions.setPriority' },
  add_tags: { icon: 'sell-outline-rounded', label: 'actions.addTags' },
  set_tags: { icon: 'sell-outline-rounded', label: 'actions.setTags' },
  remove_tags: { icon: 'sell-outline-rounded', label: 'actions.removeTags' }
}

const UNKNOWN: (typeof ACTIONS)[string] = {
  icon: 'bolt-outline-rounded',
  label: 'globals.terms.action'
}

/** describeAction is an action in words: "Definir prioridade: Alta". */
export function describeAction({ type, value, display_value: names }: RuleAction) {
  const { icon, label } = ACTIONS[type] ?? UNKNOWN
  const values = names?.length ? names : value
  const shown = (type === 'set_priority' ? values.map(priorityLabel) : values).join(', ')
  return { icon, value: shown, text: `${tAny(label)}: ${shown}` }
}

/**
 * applyMacro does to the conversation what the macro says. It is asked even with nothing left to do, because it
 * also counts the use.
 */
export async function applyMacro(conversation: UUID, { id, actions }: StagedMacro) {
  try {
    const answer = await send(
      currentConnection(),
      'POST',
      `/api/v1/conversations/${conversation}/macros/${id}/apply`,
      { body: actions }
    )
    readEnvelope(answer)
    // The server says with the status that only part of it was done.
    if (answer.status === 207) toast.warning(t('macro.partiallyApplied'))
    return true
  } catch (error) {
    toast.error(error)
    return false
  }
}
