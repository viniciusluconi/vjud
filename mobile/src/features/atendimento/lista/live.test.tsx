import { QueryObserver, useQuery } from '@tanstack/react-query'
import { act, screen } from '@testing-library/react-native'

import { queryClient } from '@/api/queries'
import type { ConversationListItem, Inbox, PushedConversation } from '@/api/types/atendimento'
import { events, type ServerEvents } from '@/realtime/events'
import { followList } from '@/realtime/socket'
import { useSession } from '@/session/store'
import { conversationPage, conversationRow, lastMessage } from '../../../../testes/conversas'
import { renderUi, signInAs } from '../../../../testes/render'
import { serve } from '../../../../testes/server'
import { useRecents } from '../busca/recents'
import { conversationKeys, inboxesQuery } from '../queries'
import { ConversationRow } from './ConversationRow'
import { listKey, listQuery, shownRows, type ListData } from './listData'
import { chooseInbox, chooseList, type ListRef } from './lists'
import { useTyping, watchConversations } from './live'

jest.mock('@/realtime/socket', () => ({ followList: jest.fn() }))

const ME = 7
let stop: () => void

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-22T15:00:00Z') })
  jest.clearAllMocks()
  queryClient.clear()
  signInAs([
    'conversations:read',
    'conversations:read_all',
    'conversations:read_assigned',
    'conversations:read_unassigned'
  ])
  stop = watchConversations()
})

afterEach(() => {
  stop()
  chooseList(null)
  chooseInbox(null)
  jest.useRealTimers()
})

const load = (list: ListRef, rows: ConversationListItem[], inbox: number | null = null) =>
  queryClient.setQueryData<ListData>(listKey({ list, inbox }), {
    pages: [conversationPage(rows)],
    pageParams: [1]
  })

const shown = (list: ListRef, inbox: number | null = null) =>
  shownRows(queryClient.getQueryData<ListData>(listKey({ list, inbox })), list, ME)
const uuids = (list: ListRef, inbox: number | null = null) =>
  shown(list, inbox).map((row) => row.uuid)
const row = (list: ListRef, uuid: string) => shown(list).find((item) => item.uuid === uuid)

/** The server says something, and what arrives together has already been put in the lists. */
function hear<Name extends keyof ServerEvents>(name: Name, data: ServerEvents[Name]) {
  events.emit(name, data as never)
  jest.advanceTimersByTime(100)
}

/** The server never sends what belongs to each person. */
function pushed(uuid: string, change: Partial<ConversationListItem> = {}): PushedConversation {
  const {
    unread_message_count: _,
    mentioned_message_uuid: __,
    pinned: ___,
    ...rest
  } = conversationRow(uuid, { last_message_at: '2026-12-22T14:00:00Z', ...change })
  return rest
}

const message = (
  uuid: string,
  from: number | 'contact',
  change?: Partial<ConversationListItem>
) => {
  const conversation = pushed(uuid, change)
  return {
    conversation_uuid: uuid,
    created_at: conversation.last_message_at,
    sender_type: from === 'contact' ? 'contact' : 'agent',
    sender_id: from === 'contact' ? 90 : from,
    conversation
  }
}

const ALL: ListRef = { kind: 'all' }
const MINE: ListRef = { kind: 'assigned' }
const FREE: ListRef = { kind: 'unassigned' }

describe('a new message', () => {
  test('takes its conversation to the top and counts as not read', () => {
    load(ALL, [conversationRow('a'), conversationRow('b', { pinned: false, tags: ['acordo'] })])
    hear('new_message', message('b', 'contact', { last_message: 'Oi', tags: ['acordo'] }))
    expect(uuids(ALL)).toEqual(['b', 'a'])
    expect(row(ALL, 'b')).toMatchObject({ last_message: 'Oi', unread_message_count: 1 })
  })

  test('keeps what is only of this person: the pin and what was not read', () => {
    load(ALL, [conversationRow('a', { pinned: true, unread_message_count: 2 })])
    hear('new_message', message('a', 'contact'))
    expect(row(ALL, 'a')).toMatchObject({ pinned: true, unread_message_count: 3 })
  })

  test("the person's own does not count", () => {
    load(ALL, [conversationRow('a')])
    hear('new_message', message('a', ME))
    expect(row(ALL, 'a')?.unread_message_count).toBe(0)
    hear('new_message', message('a', 8))
    expect(row(ALL, 'a')?.unread_message_count).toBe(1)
  })

  test('the count stops where the server stops', () => {
    load(ALL, [conversationRow('a', { unread_message_count: 10 })])
    hear('new_message', message('a', 'contact'))
    expect(row(ALL, 'a')?.unread_message_count).toBe(10)
  })

  test('from a conversation not loaded, brings it only to the lists where it belongs', () => {
    load(ALL, [])
    load(MINE, [])
    load(FREE, [])
    load({ kind: 'mentioned' }, [])
    load({ kind: 'view', id: 3 }, [])
    hear('new_message', message('nova', 'contact', { assigned_user_id: ME }))
    expect(row(ALL, 'nova')).toMatchObject({ unread_message_count: 1, pinned: false })
    expect(uuids(MINE)).toEqual(['nova'])
    expect(uuids(FREE)).toEqual([])
    expect(uuids({ kind: 'mentioned' })).toEqual([])
    expect(uuids({ kind: 'view', id: 3 })).toEqual([])
  })

  test('goes into a list filtered by inbox only when it came through that inbox', () => {
    queryClient.setQueryData(inboxesQuery.queryKey, [
      { id: 3, name: 'E-mail do escritório', channel: 'email', enabled: true } as Inbox
    ])
    load(ALL, [], 3)
    hear('new_message', message('por whatsapp', 'contact'))
    hear(
      'new_message',
      message('por e-mail', 'contact', {
        inbox_name: 'E-mail do escritório',
        inbox_channel: 'email'
      })
    )
    expect(uuids(ALL, 3)).toEqual(['por e-mail'])
  })
})

test('given to someone else, a conversation leaves one list and enters another', () => {
  load(MINE, [conversationRow('a', { assigned_user_id: ME })])
  load(FREE, [])
  hear('new_conversation', pushed('a', { assigned_user_id: 8 }))
  expect(uuids(MINE)).toEqual([])
  hear('new_conversation', pushed('a', { assigned_user_id: null }))
  expect(uuids(FREE)).toEqual(['a'])
})

test('a change in part of a conversation keeps the rest', () => {
  load(ALL, [conversationRow('a', { unread_message_count: 2, last_message: 'Oi' })])
  hear('conversation_update', { uuid: 'a', tags: ['urgente'] })
  expect(row(ALL, 'a')).toMatchObject({
    tags: ['urgente'],
    unread_message_count: 2,
    last_message: 'Oi'
  })
})

describe('what was read, here or on another device', () => {
  const read = (version: number, seenAt: string, unread?: true) => ({
    conversation_uuid: 'a',
    last_seen_at: seenAt,
    read_version: version,
    is_unread: unread
  })

  beforeEach(() => {
    load(ALL, [
      conversationRow('a', { unread_message_count: 2, last_message_at: '2026-12-22T12:00:00Z' })
    ])
  })

  test('clears the count, and an answer that arrives late changes nothing', () => {
    hear('conversation_read', read(5, '2026-12-22T12:00:00Z'))
    expect(row(ALL, 'a')?.unread_message_count).toBe(0)
    hear('conversation_read', read(4, '2026-12-22T11:00:00Z', true))
    expect(row(ALL, 'a')?.unread_message_count).toBe(0)
  })

  test('what came after what was read is still not read', () => {
    hear('conversation_read', read(5, '2026-12-22T11:59:00Z'))
    expect(row(ALL, 'a')?.unread_message_count).toBe(2)
  })

  test('marked as not read, shows at least one', () => {
    hear('conversation_read', read(5, '2026-12-22T12:00:00Z'))
    hear('conversation_read', read(6, '2026-12-22T11:00:00Z', true))
    expect(row(ALL, 'a')?.unread_message_count).toBe(1)
  })

  test('a message already read elsewhere does not count again', () => {
    hear('conversation_read', read(5, '2026-12-22T14:30:00Z'))
    hear('new_message', message('a', 'contact', { last_message_at: '2026-12-22T14:00:00Z' }))
    expect(row(ALL, 'a')?.unread_message_count).toBe(0)
  })
})

describe('how far the last message got', () => {
  const at = '2026-12-22T14:00:00Z'
  const answer = { last_message: 'Segue', last_message_sender: 'agent' as const }
  const Row = () => (
    <ConversationRow
      row={
        useQuery({ ...listQuery({ list: ALL, inbox: null }), enabled: false }).data!.pages[0]!
          .results[0]!
      }
      today={new Date()}
      team={undefined}
      draft={undefined}
      showSubject
      onPress={() => undefined}
    />
  )
  const name = () => screen.getByRole('button').props.accessibilityLabel
  /** The server says something, and what it makes the app ask is answered. */
  const tell = <Name extends keyof ServerEvents>(event: Name, data: object) =>
    act(async () => {
      hear(event, data as ServerEvents[Name])
      await jest.advanceTimersByTimeAsync(10)
    })

  beforeEach(() => {
    signInAs(['conversations:read', 'conversations:read_all', 'messages:read'])
    useSession.setState({
      appInfo: { session: true, oidc: true, push: false, last_messages: true }
    })
  })
  afterEach(() => useSession.setState({ appInfo: null }))

  test('is asked at each new message, and follows what the server says of it', async () => {
    const asked = serve({
      'GET /api/v1/app/last-messages': [lastMessage('a', { uuid: 'm1', created_at: at })]
    })
    load(ALL, [conversationRow('a')])
    await renderUi(<Row />)
    await tell('new_message', message('a', ME, answer))
    expect(asked.map(({ query }) => query.uuids)).toEqual(['a'])
    expect(name()).toMatch(/Agente: Segue, Enviada$/)
    const update = { conversation_uuid: 'a', uuid: 'm1' }
    await tell('message_update', { ...update, meta: { provider_status: 'delivered' } })
    expect(name()).toMatch(/Agente: Segue, Entregue$/)
    await tell('message_update', { ...update, meta: { provider_status: 'read' } })
    expect(name()).toMatch(/Agente: Segue, Lida$/)
    expect(asked).toHaveLength(1)
  })

  test('on the site of the office, is known by when the contact was last there', async () => {
    serve({ 'GET /api/v1/app/last-messages': [lastMessage('a', { created_at: at })] })
    load(ALL, [conversationRow('a', { inbox_channel: 'livechat' })])
    await renderUi(<Row />)
    await tell('new_message', message('a', ME, { ...answer, inbox_channel: 'livechat' }))
    expect(name()).toMatch(/, Enviada$/)
    await tell('conversation_update', { uuid: 'a', contact_last_seen_at: '2026-12-22T14:01:00Z' })
    expect(name()).toMatch(/, Lida$/)
  })
})

test('a conversation that is opened is offered by the search, until it is deleted', () => {
  load(ALL, [conversationRow('a')])
  const open = new QueryObserver(queryClient, {
    queryKey: [...conversationKeys.opened, 'a', 'mensagens'],
    enabled: false
  })
  const close = open.subscribe(() => undefined)
  expect(useRecents.getState().uuids).toEqual(['a'])
  close()
  hear('conversation_deleted', { uuid: 'a' })
  expect(useRecents.getState().uuids).toEqual([])
})

test('a pin made on another device takes the conversation to the top', () => {
  load(ALL, [conversationRow('a'), conversationRow('b', { last_message_at: null })])
  hear('conversation_pin', { conversation_uuid: 'b', pinned: true })
  expect(uuids(ALL)).toEqual(['b', 'a'])
})

test('a deleted conversation leaves every list', () => {
  load(ALL, [conversationRow('a'), conversationRow('b')])
  load(FREE, [conversationRow('a')])
  hear('conversation_deleted', { uuid: 'a' })
  expect(uuids(ALL)).toEqual(['b'])
  expect(uuids(FREE)).toEqual([])
})

test('who stops typing without saying so stops after five seconds', () => {
  events.emit('typing', { conversation_uuid: 'a', is_typing: true })
  expect(useTyping.getState().typing).toEqual({ a: true })
  jest.advanceTimersByTime(4000)
  events.emit('typing', { conversation_uuid: 'a', is_typing: true })
  jest.advanceTimersByTime(4000)
  expect(useTyping.getState().typing).toEqual({ a: true })
  jest.advanceTimersByTime(1000)
  expect(useTyping.getState().typing).toEqual({})
})

test('many messages at once draw the list a single time', async () => {
  load(
    ALL,
    Array.from({ length: 200 }, (_, index) => conversationRow(`c${index}`))
  )
  const draw = jest.fn()
  function List() {
    draw(useQuery({ ...listQuery({ list: ALL, inbox: null }), enabled: false }).data)
    return null
  }
  await renderUi(<List />)
  draw.mockClear()
  for (let index = 0; index < 60; index++)
    events.emit('new_message', message(`c${index}`, 'contact'))
  await act(async () => jest.advanceTimersByTime(110))
  expect(draw).toHaveBeenCalledTimes(1)
  expect(shown(ALL).filter((item) => item.unread_message_count === 1)).toHaveLength(60)
})

describe('following', () => {
  test('asks for the changes of the conversations of the open list, once for each set', () => {
    load(ALL, [conversationRow('a'), conversationRow('b')])
    load(MINE, [conversationRow('minha', { assigned_user_id: ME })])
    jest.advanceTimersByTime(300)
    expect(followList).toHaveBeenLastCalledWith(['a', 'b'])

    hear('new_message', message('a', 'contact'))
    jest.advanceTimersByTime(300)
    expect(followList).toHaveBeenCalledTimes(1)

    chooseList(MINE)
    jest.advanceTimersByTime(300)
    expect(followList).toHaveBeenLastCalledWith(['minha'])
  })

  test('goes on while messages do not stop arriving', () => {
    load(ALL, [])
    jest.advanceTimersByTime(300)
    for (let index = 0; index < 10; index++) hear('new_message', message(`c${index}`, 'contact'))
    expect(jest.mocked(followList).mock.calls.length).toBeGreaterThan(1)
  })
})

test('after a drop, the lists are read again', () => {
  load(ALL, [conversationRow('a')])
  const again = jest.spyOn(queryClient, 'invalidateQueries')
  events.emit('reconnected')
  expect(again).toHaveBeenCalledWith({ queryKey: conversationKeys.lists })
})
