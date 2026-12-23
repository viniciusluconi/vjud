import { queryOptions, useQuery } from '@tanstack/react-query'

import { api } from '@/api/client'

const statusQuery = queryOptions({
  queryKey: ['transcricao'],
  queryFn: ({ signal }) =>
    api.get<{ enabled: boolean }>('/api/v1/ai/transcription/status', { signal }),
  staleTime: Infinity
})

/** useTranscription tells whether the office has transcription set up. */
export const useTranscription = () => useQuery(statusQuery).data?.enabled ?? false
