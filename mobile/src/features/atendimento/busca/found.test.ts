import type { ConversationListItem, ConversationResult } from '@/api/types/atendimento'
import { conversationRow } from '../../../../testes/conversas'
import { NO_FILTERS, type SearchFilters } from './filters'
import { joinConversations } from './found'

const listed = (uuid: string, name: string, change: Partial<ConversationListItem> = {}) => {
  const row = conversationRow(uuid, change)
  return { ...row, contact: { ...row.contact, first_name: name, last_name: '' } }
}
const result = (uuid: string, change: Partial<ConversationResult> = {}) =>
  ({ ...conversationRow(uuid), team_name: null, ...change }) as ConversationResult

const uuids = (
  loaded: ConversationListItem[],
  found: ConversationResult[],
  term: string,
  filters: Partial<SearchFilters> = {}
) => joinConversations(loaded, found, term, { ...NO_FILTERS, ...filters }).map(({ uuid }) => uuid)

test('finds by name what the lists have, and what only the server has', () => {
  const loaded = [listed('a', 'João'), listed('b', 'Maria')]
  expect(uuids(loaded, [], 'joao')).toEqual(['a'])
  expect(uuids(loaded, [result('c')], 'maria')).toEqual(['b', 'c'])
})

test('what was said is not a way to find one: that is of the messages', () => {
  const row = listed('a', 'João', { last_message: 'Segue o acordo', subject: 'Honorários' })
  expect(uuids([row], [], 'acordo')).toEqual([])
  expect(uuids([row], [], 'honorarios')).toEqual(['a'])
})

test('without a term finds nothing, whatever the lists have', () => {
  expect(uuids([listed('a', 'João')], [], '')).toEqual([])
})

test('one in both is there once, as the list knows it', () => {
  const row = listed('a', 'João', { unread_message_count: 3 })
  const found = joinConversations([row], [result('a')], 'joao', NO_FILTERS)
  expect(found).toEqual([row])
  // The server may have found it by something the row does not have.
  expect(joinConversations([row], [result('a')], 'outra coisa', NO_FILTERS)).toEqual([row])
})

test('puts first the one with that number, and the others in the order chosen', () => {
  const at = (day: number) => ({ last_message_at: `2026-12-${day}T12:00:00Z` })
  const loaded = [
    listed('meio', 'Ana 105', { ...at(12), created_at: '2026-01-03T12:00:00Z' }),
    listed('sem mensagem', 'Ana 105', {
      last_message_at: null,
      created_at: '2026-01-02T12:00:00Z'
    }),
    listed('novo', 'Ana 105', { ...at(14), created_at: '2026-01-01T12:00:00Z' })
  ]
  const number = result('numero', { ...at(10), reference_number: '105' })
  const inOrder = (sort: SearchFilters['sort']) => uuids(loaded, [number], '105', { sort })
  expect(inOrder('newest')).toEqual(['numero', 'novo', 'meio', 'sem mensagem'])
  expect(inOrder('oldest')).toEqual(['numero', 'meio', 'novo', 'sem mensagem'])
  expect(inOrder('started_first')).toEqual(['numero', 'novo', 'sem mensagem', 'meio'])
  expect(inOrder('started_last')).toEqual(['numero', 'meio', 'sem mensagem', 'novo'])
})
