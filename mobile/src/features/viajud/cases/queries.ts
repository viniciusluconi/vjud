import { infiniteQueryOptions, keepPreviousData, useInfiniteQuery } from '@tanstack/react-query'
import { useIsFocused } from 'expo-router'

import type { CaseRow, CasesFilter, CasesPage } from '@/api/types/viajud'
import { viajudApi } from '@/api/viajud'
import { viajudKeys } from '../courts'

export const CASE_FILTERS: readonly CasesFilter[] = ['todos', 'na_lista', 'fora', 'pecas']

/**
 * joinPages puts the pages in one list. The most recently changed case comes first, so a case that changed between
 * two pages may be in both.
 */
export function joinPages(pages: CasesPage[]) {
  const rows = new Map<number, CaseRow>()
  for (const row of pages.flatMap(({ processos }) => processos)) {
    if (!rows.has(row.id)) rows.set(row.id, row)
  }
  return { rows: [...rows.values()], counts: pages.at(-1)?.contagem }
}

const casesQuery = (search: string, filter: CasesFilter) =>
  infiniteQueryOptions({
    queryKey: [...viajudKeys.casePages, filter, search],
    queryFn: ({ pageParam, signal }) =>
      viajudApi.getCases({ q: search, filtro: filter, pagina: pageParam }, { signal }),
    initialPageParam: 1,
    getNextPageParam: ({ pagina, paginas }) => (pagina < paginas ? pagina + 1 : undefined)
  })

/** useCases reads the cases of a search, page after page. What is on the screen stays until the answer comes. */
export function useCases(search: string, filter: CasesFilter) {
  const focused = useIsFocused()
  return useInfiniteQuery({
    ...casesQuery(search, filter),
    select: ({ pages }) => joinPages(pages),
    placeholderData: keepPreviousData,
    subscribed: focused
  })
}
