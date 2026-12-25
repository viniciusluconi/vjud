import { queryClient } from '@/api/queries'
import type { JunoMessage } from '@/api/types/juno'
import { events } from '@/realtime/events'
import { answer, question } from '../../../testes/juno'
import { signInAs } from '../../../testes/render'
import { Dropped, Refusal, serve, type Asked } from '../../../testes/server'
import {
  ask,
  chatQuery,
  clear,
  everything,
  junoKeys,
  loadOlder,
  mark,
  reach,
  remove,
  setInSight,
  watchJuno
} from './chat'
import type { Chat } from './messages'

const MESSAGES = '/api/v1/juno/messages'
const known = () => queryClient.getQueryData<Chat>(junoKeys.chat)
const ids = () => known()?.messages.map(({ id }) => id)
const page = (messages: JunoMessage[], has_more = false) => ({ messages, has_more })
const reads = (asked: Asked[]) => asked.filter(({ what }) => what === `GET ${MESSAGES}`)

let stopWatching: () => void
beforeEach(() => {
  signInAs([])
  setInSight(false)
  stopWatching = watchJuno()
})
afterEach(() => stopWatching())

test('what the live connection brings goes to the conversation, and the text of an answer grows', async () => {
  serve({ [`GET ${MESSAGES}`]: page([question(101)]) })
  await queryClient.fetchQuery(chatQuery)
  events.emit('juno_message', answer(102, { status: 'running', html: '' }))
  events.emit('juno_text', { uuid: 'm102', html: '<p>Um mom' })
  expect(known()?.messages.at(-1)?.html).toBe('<p>Um mom')
  events.emit('juno_message', answer(102, { updated_at: '2026-12-15T10:00:05Z' }))
  expect(known()?.messages.at(-1)?.status).toBe('done')
  expect(ids()).toEqual([101, 102])
})

test('what was deleted does not come back with something said before it', async () => {
  serve({ [`GET ${MESSAGES}`]: page([question(111), answer(112)]) })
  await queryClient.fetchQuery(chatQuery)
  events.emit('juno_deleted', { ids: [112] })
  events.emit('juno_message', answer(112, { updated_at: '2026-12-15T10:00:05Z' }))
  expect(ids()).toEqual([111])
})

test('something sent without an answer is not sent again when it is in the conversation', async () => {
  let there = false
  const sent = question(122, { content: 'Resuma a semana' })
  const asked = serve({
    [`GET ${MESSAGES}`]: () => page(there ? [question(121), sent] : [question(121)]),
    [`POST ${MESSAGES}`]: () => {
      there = true
      throw new Dropped()
    }
  })
  await queryClient.fetchQuery(chatQuery)
  await ask({ content: 'Resuma a semana', files: [] })
  expect(ids()).toEqual([121, 122])
  expect(asked.filter(({ what }) => what.startsWith('POST'))).toHaveLength(1)
})

test('something sent that did not get there says so, and is looked for before it goes again', async () => {
  let online = false
  let arrived = false
  const request = { content: 'Resuma o mês', files: [] }
  const asked = serve({
    [`GET ${MESSAGES}`]: () => {
      if (!online) throw new Dropped()
      return page(
        arrived ? [question(131), question(132, { content: 'Resuma o mês' })] : [question(131)]
      )
    },
    [`POST ${MESSAGES}`]: () => {
      throw new Dropped()
    }
  })
  online = true
  await queryClient.fetchQuery(chatQuery)
  online = false
  await expect(ask(request)).rejects.toThrow()
  online = true
  arrived = true
  await ask(request)
  expect(asked.filter(({ what }) => what.startsWith('POST'))).toHaveLength(1)
})

test('a refusal is told as it is, and nothing is looked for', async () => {
  const asked = serve({
    [`GET ${MESSAGES}`]: page([]),
    [`POST ${MESSAGES}`]: () => {
      throw new Refusal(400, 'A mensagem é longa demais.')
    }
  })
  await queryClient.fetchQuery(chatQuery)
  await expect(ask({ content: 'x', files: [] })).rejects.toThrow('A mensagem é longa demais.')
  expect(reads(asked)).toHaveLength(1)
})

test('older messages come before the ones known, and a quote is reached however far back it is', async () => {
  const asked = serve({
    [`GET ${MESSAGES}`]: ({ query }: Asked) => {
      if (query.from) return page([question(140), answer(141)], true)
      return query.before_id ? page([answer(143)], true) : page([question(144)], true)
    }
  })
  await queryClient.fetchQuery(chatQuery)
  await Promise.all([loadOlder(), loadOlder()])
  expect(ids()).toEqual([143, 144])
  expect(reads(asked).at(-1)?.query).toMatchObject({ before_id: '144' })
  expect(reads(asked)).toHaveLength(2)
  expect(await reach('m140')).toBe(true)
  expect(ids()).toEqual([140, 141, 143, 144])
  expect(await reach('m1')).toBe(false)
})

test('a mark that was refused goes back to what it was', async () => {
  serve({
    [`GET ${MESSAGES}`]: page([answer(151)]),
    [`PUT ${MESSAGES}/m151/mark`]: () => {
      throw new Refusal(500, 'Algo deu errado.')
    }
  })
  await queryClient.fetchQuery(chatQuery)
  const marking = mark(answer(151), { starred: true })
  expect(known()?.messages[0]?.starred).toBe(true)
  await expect(marking).rejects.toThrow('Algo deu errado.')
  expect(known()?.messages[0]?.starred).toBe(false)
})

test('messages are deleted one by one or all but the ones with a star', async () => {
  const asked = serve({
    [`GET ${MESSAGES}`]: page([question(161), answer(162, { starred: true }), answer(163)]),
    [`DELETE ${MESSAGES}`]: ({ body }: Asked) => ({ ids: body?.all ? [163] : [161] })
  })
  await queryClient.fetchQuery(chatQuery)
  await remove(['m161'])
  expect(ids()).toEqual([162, 163])
  await clear(true)
  expect(ids()).toEqual([162])
  expect(asked.flatMap(({ what, body }) => (what.startsWith('DELETE') ? [body] : []))).toEqual([
    { uuids: ['m161'] },
    { all: true, keep_starred: true }
  ])
})

test('the whole conversation is read to be exported', async () => {
  serve({
    [`GET ${MESSAGES}`]: ({ query }: Asked) =>
      query.before_id ? page([question(171)]) : page([answer(172), question(173)], true)
  })
  expect((await everything()).map(({ id }) => id)).toEqual([171, 172, 173])
})
