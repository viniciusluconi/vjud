import { queryClient } from '@/api/queries'
import type { ConversationListItem, Inbox, Priority, Tag } from '@/api/types/atendimento'
import { conversationRow } from '../../../../testes/conversas'
import { inboxesQuery, prioritiesQuery, tagsQuery } from '../queries'
import {
  countFilters,
  filtersParam,
  NO_FILTERS,
  passes,
  UNASSIGNED,
  type SearchFilters
} from './filters'

const sent = (filters: Partial<typeof NO_FILTERS>) =>
  JSON.parse(filtersParam({ ...NO_FILTERS, ...filters }) ?? '[]')

test('nothing chosen sends no filter', () => {
  expect(filtersParam(NO_FILTERS)).toBeUndefined()
  expect(countFilters(NO_FILTERS)).toBe(0)
})

test('writes the filters as the web does', () => {
  expect(
    sent({
      assignee: UNASSIGNED,
      team: 9,
      tags: [2, 5],
      from: '2026-01-01',
      until: '2026-01-31'
    })
  ).toEqual([
    { model: 'conversations', field: 'assigned_user_id', operator: 'not set', value: '' },
    { model: 'conversations', field: 'assigned_team_id', operator: 'equals', value: '9' },
    { model: 'conversations', field: 'tags', operator: 'contains', value: '[2,5]' },
    {
      model: 'conversations',
      field: 'created_at',
      operator: 'between',
      value: '2026-01-01,2026-01-31'
    }
  ])
})

test('one date alone leaves the other end open, and swapped dates still find something', () => {
  expect(sent({ from: '2026-12-01' })[0].value).toBe('2026-12-01,2999-12-31')
  expect(sent({ until: '2026-12-01' })[0].value).toBe('1900-01-01,2026-12-01')
  expect(sent({ from: '2026-12-31', until: '2026-12-01' })[0].value).toBe('2026-12-01,2026-12-31')
})

test('another order counts as a filter, and is not sent as one', () => {
  expect(countFilters({ ...NO_FILTERS, sort: 'oldest' })).toBe(1)
  expect(filtersParam({ ...NO_FILTERS, sort: 'oldest' })).toBeUndefined()
})

test('counts the two dates as one filter', () => {
  expect(countFilters({ ...NO_FILTERS, inbox: 3, from: '2026-12-01', until: '2026-12-31' })).toBe(2)
  expect(countFilters({ ...NO_FILTERS, tags: [1, 2] })).toBe(1)
})

describe('a conversation of the lists passes as the server would say', () => {
  const does = (filters: Partial<SearchFilters>, row: Partial<ConversationListItem> = {}) =>
    passes(conversationRow('a', row), { ...NO_FILTERS, ...filters })

  beforeEach(() => {
    queryClient.setQueryData(inboxesQuery.queryKey, [
      { id: 1, name: 'WhatsApp do escritório', channel: 'whatsapp' },
      { id: 3, name: 'E-mail', channel: 'email' }
    ] as Inbox[])
    queryClient.setQueryData(prioritiesQuery.queryKey, [{ id: 3, name: 'High' }] as Priority[])
    queryClient.setQueryData(tagsQuery.queryKey, [
      { id: 2, name: 'acordo' },
      { id: 5, name: 'urgente' }
    ] as Tag[])
  })
  afterEach(() => queryClient.clear())

  test('without filters', () => expect(does({})).toBe(true))

  test('by inbox, agent and team', () => {
    expect([does({ inbox: 1 }), does({ inbox: 3 })]).toEqual([true, false])
    expect(does({ assignee: 7 }, { assigned_user_id: 7 })).toBe(true)
    expect(does({ assignee: 7 }, { assigned_user_id: 8 })).toBe(false)
    expect(does({ assignee: UNASSIGNED })).toBe(true)
    expect(does({ assignee: UNASSIGNED }, { assigned_user_id: 7 })).toBe(false)
    expect(does({ team: 9 }, { assigned_team_id: 9 })).toBe(true)
    expect(does({ team: UNASSIGNED }, { assigned_team_id: 9 })).toBe(false)
  })

  test('by priority, and by any of the tags', () => {
    expect([does({ priority: 3 }, { priority: 'High' }), does({ priority: 3 })]).toEqual([
      true,
      false
    ])
    expect(does({ tags: [2, 5] }, { tags: ['urgente'] })).toBe(true)
    expect(does({ tags: [2] }, { tags: ['urgente'] })).toBe(false)
  })

  test('by the day it began, both ends included', () => {
    const began = { created_at: '2026-12-10T12:00:00Z' }
    expect(does({ from: '2026-12-10', until: '2026-12-10' }, began)).toBe(true)
    expect(does({ from: '2026-12-11' }, began)).toBe(false)
    expect(does({ until: '2026-12-09' }, began)).toBe(false)
  })

  test('only when it passes every one', () => {
    const row = { assigned_user_id: 7, tags: ['acordo'] }
    expect(does({ assignee: 7, tags: [2] }, row)).toBe(true)
    expect(does({ assignee: 7, tags: [5] }, row)).toBe(false)
  })
})
