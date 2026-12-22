import { queryOptions, useQuery } from '@tanstack/react-query'

import { api } from '@/api/client'
import type { Message } from '@/api/types/atendimento'

/** What is under a recording: nothing, how its transcription is going, or a way to ask for it. */
export type TranscriptState =
  'pending' | 'done' | 'empty' | 'failed' | 'unsupported' | 'available' | null

export const transcriptOf = (message: Message) => (message.meta.transcript ?? '').trim()

export function transcriptState(
  message: Message,
  { asking, canAsk }: { asking: boolean; canAsk: boolean }
): TranscriptState {
  if (message.private || message.id <= 0) return null
  const status = message.meta.transcript_status
  if (asking || status === 'pending') return 'pending'
  if (transcriptOf(message)) return 'done'
  if (status === 'empty' || status === 'failed' || status === 'unsupported') return status
  return canAsk ? 'available' : null
}

const statusQuery = queryOptions({
  queryKey: ['transcricao'],
  queryFn: ({ signal }) =>
    api.get<{ enabled: boolean }>('/api/v1/ai/transcription/status', { signal }),
  staleTime: Infinity
})

/** useTranscription tells whether the office has transcription set up. */
export const useTranscription = () => useQuery(statusQuery).data?.enabled ?? false
