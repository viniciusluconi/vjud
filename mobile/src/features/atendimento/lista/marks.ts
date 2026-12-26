import { queryOptions } from '@tanstack/react-query'

import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type { ConversationMarks } from '@/api/types/atendimento'

// What the person marked on the conversations, only for themselves: favorite, archived and muted. The rows of the
// lists do not bring it, nor does what the server tells of a conversation.

type Marks = Omit<ConversationMarks, 'conversation_uuid'>

const NOTHING: Marks = { favorite: false, archived: false, muted_until: null }

/** Every conversation with a mark, by uuid. An older server has none of this, and nothing about it is offered. */
export const marksQuery = queryOptions({
  queryKey: ['marcas'],
  queryFn: async ({ signal }) => {
    const all = await api.get<ConversationMarks[]>('/api/v1/conversations/marks', { signal })
    return Object.fromEntries(all.map((marks) => [marks.conversation_uuid, marks as Marks]))
  }
})

/** marksIn gives the marks of a conversation. Undefined while nobody knows them. */
export const marksIn = (all: Record<string, Marks> | undefined, uuid: string) =>
  all && (all[uuid] ?? NOTHING)

export const marksOf = (uuid: string) =>
  marksIn(queryClient.getQueryData(marksQuery.queryKey), uuid)

export const isMuted = (marks: Marks | undefined) =>
  Boolean(marks?.muted_until && Date.parse(marks.muted_until) > Date.now())

export const hasArchived = (all: Record<string, Marks> | undefined) =>
  Object.values(all ?? {}).some(({ archived }) => archived)

/** rememberMarks takes the marks of one conversation as the server just told them. */
export function rememberMarks({ conversation_uuid: uuid, ...marks }: ConversationMarks) {
  queryClient.setQueryData(marksQuery.queryKey, (all) => all && { ...all, [uuid]: marks })
}

export type { Marks }
