import { queryClient } from '@/api/queries'
import type { Conversation, Message } from '@/api/types/atendimento'
import { endSession } from '@/session'
import { useToasts } from '@/ui/toast'
import { signInAs } from '../../../../testes/render'
import { Refusal, serve } from '../../../../testes/server'
import { loadOlder } from '../conversa/messages'
import { conversationKeys } from '../queries'
import { isBlank } from './content'
import { contentOf, edit, openDrafts, slotOf } from './drafts'
import { sendContent } from './send'

// What was on its way when the person left, and someone else signed in on the same phone.

const conversation = { uuid: 'c1', inbox_channel: 'whatsapp' } as Conversation
const reply = slotOf(conversation, 'reply')
const note = slotOf(conversation, 'private_note')
const MESSAGES = '/api/v1/conversations/c1/messages'
const PERMISSIONS = ['messages:read', 'messages:write', 'messages:write_private']

/** An answer that comes when it is told to. */
function waiting() {
  let answer: (value: unknown) => void = () => {}
  let refuse: (error: unknown) => void = () => {}
  const promise = new Promise((resolve, reject) => {
    answer = resolve
    refuse = reject
  })
  return { promise, answer, refuse }
}

const settle = (time = 30) => new Promise((resolve) => setTimeout(resolve, time))

const enter = (id: number) => {
  signInAs(PERMISSIONS, { id })
  openDrafts('c1', 'reply')
}

afterEach(() => endSession())

test('a draft that waited behind a slow one is not saved for who comes next, whose own are', async () => {
  const first = waiting()
  const DRAFT = 'POST /api/v1/conversations/c1/draft'
  let calls = 0
  const asked = serve({ [DRAFT]: () => (calls++ ? {} : first.promise) })
  const texts = () => asked.filter(({ what }) => what === DRAFT).map(({ body }) => body?.content)

  enter(7)
  edit(reply, { text: 'Bom dia' })
  await settle(600)
  edit(reply, { text: 'Bom dia, Marcos' })
  await settle(600)
  expect(texts()).toEqual(['<p>Bom dia</p>'])

  await endSession()
  enter(8)
  first.answer({})
  await settle()
  expect(texts()).toHaveLength(1)
  edit(reply, { text: 'Boa tarde' })
  await settle(600)
  expect(texts()).toEqual(['<p>Bom dia</p>', '<p>Boa tarde</p>'])
})

test('a message refused after the person left does not come back to the field of who comes next', async () => {
  const sent = waiting()
  serve({ [`POST ${MESSAGES}`]: () => sent.promise })
  enter(7)
  edit(note, { text: 'O cliente pediu desconto' })
  expect(await sendContent({ conversation, kind: 'private_note' })).toBe(true)

  await endSession()
  enter(8)
  sent.refuse(new Refusal(400, 'A conversa foi encerrada'))
  await settle()
  expect(isBlank(contentOf(note))).toBe(true)
  expect(useToasts.getState().items).toEqual([])
})

test('older messages asked for by who left do not keep who comes next from asking for them', async () => {
  const pages = [waiting(), waiting()]
  const asked = serve({ [`GET ${MESSAGES}`]: () => pages[asked.length - 1]!.promise })
  const open = () =>
    queryClient.setQueryData(conversationKeys.messages('c1'), {
      messages: [{ uuid: 'm1', id: 1, created_at: '2026-12-22T12:00:00Z' } as Message],
      total: 40
    })
  enter(7)
  open()
  void loadOlder('c1')
  await settle()

  await endSession()
  enter(8)
  open()
  void loadOlder('c1')
  await settle()
  expect(asked).toHaveLength(2)
})
