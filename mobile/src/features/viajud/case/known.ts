import type { InfiniteData } from '@tanstack/react-query'

import { queryClient } from '@/api/queries'
import type { CasesPage, NoticesQueue } from '@/api/types/viajud'
import { viajudKeys } from '../courts'

/** knownNumber finds the number of a case in the lists already read, to name its page while it loads. */
export function knownNumber(id: number) {
  const queues = queryClient.getQueriesData<NoticesQueue>({ queryKey: viajudKeys.queues })
  const lists = queryClient.getQueriesData<InfiniteData<CasesPage>>({
    queryKey: viajudKeys.casePages
  })
  const cases = [
    ...queues.flatMap(([, queue]) => queue?.itens ?? []),
    ...lists.flatMap(([, list]) => list?.pages.flatMap(({ processos }) => processos) ?? [])
  ]
  return cases.find((item) => item.id === id)?.numero
}
