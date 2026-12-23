import { InfiniteQueryObserver } from '@tanstack/react-query'
import { waitFor } from '@testing-library/react-native'

import { queryClient } from '@/api/queries'
import type { AIThreadMessage } from '@/api/types/atendimento'
import { events } from '@/realtime/events'
import { signInAs } from '../../../../testes/render'
import { Dropped, Refusal, serve } from '../../../../testes/server'
import {
  actOnThread,
  markThreadRead,
  sendToThread,
  threadMessagesQuery,
  threadsQuery,
  watchThreads
} from './threads'

const MESSAGES = '/api/v1/ai/threads/1/messages'
const READ = 'PUT /api/v1/ai/threads/1/read'

const message = (id: number, change: Partial<AIThreadMessage> = {}) =>
  ({
    uuid: `m${id}`,
    id,
    assistant_id: 1,
    author: 'ai',
    author_id: null,
    kind: 'message',
    status: '',
    content: `Mensagem ${id}`,
    meta: {},
    created_at: '2026-12-15T10:00:00Z',
    updated_at: '2026-12-15T10:00:00Z',
    ...change
  }) as AIThreadMessage

const mine = (id: number, content: string) =>
  message(id, { author: 'agent', author_id: 7, content })

const known = () =>
  queryClient
    .getQueryData(threadMessagesQuery(1).queryKey)
    ?.pages.map((page) => page.map(({ id }) => id))

const sent = (asked: ReturnType<typeof serve>) =>
  asked.filter(({ what }) => what === `POST ${MESSAGES}`)

const statusOf = (id: number) =>
  queryClient
    .getQueryData(threadMessagesQuery(1).queryKey)
    ?.pages.flat()
    .find((item) => item.id === id)?.status

const stops: (() => void)[] = []

/** The thread is on the screen with two pages: the newest first, each one oldest first. */
function open() {
  queryClient.setQueryData(threadMessagesQuery(1).queryKey, {
    pages: [
      [message(13), message(14)],
      [message(11), message(12)]
    ],
    pageParams: [undefined, 13]
  })
  queryClient.setQueryData(threadsQuery.queryKey, [
    {
      assistant_id: 1,
      name: 'Íris',
      avatar_url: null,
      unread: 2,
      pending: 0,
      last_read_id: 12,
      last: null
    }
  ])
  const screen = new InfiniteQueryObserver(queryClient, threadMessagesQuery(1))
  stops.push(screen.subscribe(() => undefined))
}

beforeEach(() => {
  signInAs(['conversations:read_all', 'messages:write'])
  stops.push(watchThreads())
})

afterEach(() => stops.splice(0).forEach((stop) => stop()))

test('a message that arrives goes to the end of the thread, once', () => {
  serve({})
  open()
  events.emit('ai_thread_message', message(15) as never)
  events.emit('ai_thread_message', message(15) as never)
  expect(known()).toEqual([
    [13, 14, 15],
    [11, 12]
  ])
})

test('a change shows in the message, wherever it is', () => {
  serve({})
  open()
  const change = { status: 'accepted', updated_at: '2026-12-15T10:05:00Z' }
  events.emit('ai_thread_message_update', message(11, change) as never)
  expect(statusOf(11)).toBe('accepted')
})

test('a change in a message older than what was read does not put it out of place', () => {
  serve({})
  open()
  events.emit('ai_thread_message_update', message(3) as never)
  expect(known()).toEqual([
    [13, 14],
    [11, 12]
  ])
})

describe('sending', () => {
  test('a message whose answer was lost, but which arrived, is not sent again', async () => {
    const asked = serve({
      [`POST ${MESSAGES}`]: () => {
        throw new Dropped()
      },
      [`GET ${MESSAGES}`]: [message(14), mine(15, 'Pode aceitar')]
    })
    open()
    await sendToThread(1, 'Pode aceitar')
    expect(sent(asked)).toHaveLength(1)
    expect(known()?.[0]).toEqual([14, 15])
  })

  test('without a way to know whether it arrived, it fails, and is looked for before going again', async () => {
    let connected = false
    const asked = serve({
      [`POST ${MESSAGES}`]: () => {
        throw new Dropped()
      },
      [`GET ${MESSAGES}`]: () => {
        if (!connected) throw new Dropped()
        return [message(14), mine(15, 'Pode aceitar')]
      }
    })
    open()
    await expect(sendToThread(1, 'Pode aceitar')).rejects.toMatchObject({ uncertain: true })
    connected = true
    await sendToThread(1, 'Pode aceitar')
    expect(sent(asked)).toHaveLength(1)
  })

  test('the same words said before, or in answer to something else, are not taken for it', async () => {
    let drops = 1
    const asked = serve({
      [`POST ${MESSAGES}`]: () => {
        if (drops-- > 0) throw new Dropped()
        return mine(16, 'Sim')
      },
      [`GET ${MESSAGES}`]: [
        mine(14, 'Sim'),
        { ...mine(15, 'Sim'), meta: { reply_to: { uuid: 'm13', from: 'ai', text: 'Outro' } } }
      ]
    })
    open()
    await expect(sendToThread(1, 'Sim')).rejects.toMatchObject({ uncertain: true })
    await sendToThread(1, 'Sim')
    expect(sent(asked)).toHaveLength(2)
  })

  test('what the server refused is not looked for', async () => {
    const asked = serve({
      [`POST ${MESSAGES}`]: () => {
        throw new Refusal(404, 'Esta mensagem não existe mais na conversa com a IA.')
      }
    })
    open()
    await expect(sendToThread(1, 'Sim', 'm3')).rejects.toMatchObject({ kind: 'notFound' })
    expect(asked.map(({ what }) => what)).toEqual([`POST ${MESSAGES}`])
  })
})

test('a decision someone else took first is refused, and the message shows what they decided', async () => {
  serve({
    [`POST ${MESSAGES}/m14/action`]: () => {
      throw new Refusal(409, 'Esta mensagem já foi resolvida por outra pessoa.')
    },
    [`GET ${MESSAGES}`]: [message(13), message(14, { status: 'rejected' })]
  })
  open()
  await expect(actOnThread(1, 'm14', 'accept')).rejects.toMatchObject({ status: 409 })
  await waitFor(() => expect(statusOf(14)).toBe('rejected'))
})

test('reading clears the count at once, and is told to the server only when there is something new', async () => {
  const asked = serve({ [READ]: true })
  open()
  await markThreadRead(1, 14)
  expect(queryClient.getQueryData(threadsQuery.queryKey)?.[0]).toMatchObject({
    unread: 0,
    last_read_id: 14
  })
  await markThreadRead(1, 14)
  expect(asked.map(({ what, body }) => [what, body])).toEqual([[READ, { last_read_id: 14 }]])
})
