import type { ConversationListItem, ConversationResult, SearchSort } from '@/api/types/atendimento'
import { conversationMatchesSearch } from '@/shared/atendimento'
import type { RowItem } from '../lista/listData'
import { passes, type SearchFilters } from './filters'

// The conversations of a search, by who they are with, their subject and their number: what was said in them is among
// the messages. The lists already in memory are looked at from the first letter, and the server finds the others.

const at = (moment: string | null, missing: number) => (moment ? Date.parse(moment) : missing)

/** The server's own orders. What has no message comes last. */
const ORDERS: Record<SearchSort, (a: RowItem, b: RowItem) => number> = {
  newest: (a, b) => at(b.last_message_at, -Infinity) - at(a.last_message_at, -Infinity),
  oldest: (a, b) => at(a.last_message_at, Infinity) - at(b.last_message_at, Infinity),
  started_first: (a, b) => at(a.created_at, 0) - at(b.created_at, 0),
  started_last: (a, b) => at(b.created_at, 0) - at(a.created_at, 0)
}

/**
 * joinConversations puts together what the lists have and what the server found, each once and in the order asked for.
 * Of one in both, the row of the list knows more, and is kept up to date. Without a term there is nothing to find.
 */
export function joinConversations(
  loaded: ConversationListItem[],
  found: ConversationResult[],
  term: string,
  filters: SearchFilters
): RowItem[] {
  if (!term) return []
  const known = new Map(loaded.map((row) => [row.uuid, row]))
  const own = loaded.filter((row) => conversationMatchesSearch(row, term) && passes(row, filters))
  const rows = new Map<string, RowItem>(own.map((row) => [row.uuid, row]))
  for (const row of found) rows.set(row.uuid, known.get(row.uuid) ?? row)
  const isNumber = (row: RowItem) => Number(row.reference_number === term)
  return [...rows.values()].sort((a, b) => isNumber(b) - isNumber(a) || ORDERS[filters.sort](a, b))
}
