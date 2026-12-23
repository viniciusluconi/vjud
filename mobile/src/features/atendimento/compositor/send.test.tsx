import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import { View } from 'react-native'

import { api } from '@/api/client'
import { ApiError } from '@/api/errors'
import { queryClient } from '@/api/queries'
import type { Conversation, DraftMeta, Message } from '@/api/types/atendimento'
import { events } from '@/realtime/events'
import { useToasts } from '@/ui/toast'
import { renderUi, signInAs } from '../../../../testes/render'
import { conversationKeys, draftsQuery, inboxesQuery } from '../queries'
import type { Content, StagedFile } from './content'
import { contentOf, edit, slotOf, useDrafts } from './drafts'
import { discardOutgoing, retryOutgoing, useOutbox } from './outbox'
import { partsOf, sendContent } from './send'
import { mentionToken } from './text'
import { linkedQuery } from './whatsapp'

const HOUR = 60 * 60_000
const ago = (time: number) => new Date(Date.now() - time).toISOString()

const conversation = {
  uuid: 'c1',
  inbox_id: 1,
  inbox_channel: 'whatsapp',
  contact_last_inbound_at: ago(HOUR),
  tags: [],
  contact: { email: 'beatriz@cliente.invalid' }
} as unknown as Conversation
const MESSAGES = '/api/v1/conversations/c1/messages'
const DRAFT = '/api/v1/conversations/c1/draft'

const file = (name: string, type: string, id: number): StagedFile => ({
  key: name,
  name,
  type,
  size: 10,
  uri: `file:///${name}`,
  media: { id, uuid: `u${id}`, url: '', size: 10, filename: name, content_type: type }
})
const photo = file('foto.jpg', 'image/jpeg', 11)
const contract = file('contrato.pdf', 'application/pdf', 12)
const audio = file('recado.m4a', 'audio/mp4', 13)

const reply = slotOf(conversation, 'reply')
const note = slotOf(conversation, 'private_note')
const write = (content: Partial<Content>, slot = reply) => edit(slot, content)

const post = jest.spyOn(api, 'post')
const get = jest.spyOn(api, 'get')
const bodies = () =>
  post.mock.calls
    .filter(([path]) => path === MESSAGES)
    .map(([, body]) => body as Record<string, unknown>)
const thread = () =>
  queryClient.getQueryData<{ messages: Message[] }>(conversationKeys.messages('c1'))!.messages
const toasts = () => useToasts.getState().items.map(({ text }) => text)

const dropped = () => new ApiError('offline', 'O servidor não respondeu.', { uncertain: true })

let nextId = 1
/** The server keeps the message as it came. */
const accepted = (body: Record<string, unknown>, change: Partial<Message> = {}) =>
  ({
    id: nextId++,
    uuid: `m${nextId}`,
    created_at: new Date().toISOString(),
    type: 'outgoing',
    status: 'pending',
    private: body.private,
    sender_id: 7,
    content: body.message,
    attachments: [],
    meta: body.echo_id ? { echo_id: body.echo_id } : {},
    ...change
  }) as unknown as Message

/** The next message only has its answer when the test calls what this gives. */
function holdAnswer() {
  let answer: () => void = () => undefined
  post.mockImplementationOnce(
    (_, body) => new Promise((resolve) => (answer = () => resolve(accepted(body as never))))
  )
  return () => answer()
}

/** The draft the server has, which is what comes back when the app is closed and opened again. */
let kept: { content: string; meta: DraftMeta } | null = null

/** Lets what is waiting run. */
const settled = () => act(() => jest.advanceTimersByTimeAsync(2000))

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['performance'] })
  signInAs(['messages:write', 'messages:write_private'])
  queryClient.setQueryData(draftsQuery.queryKey, [])
  queryClient.setQueryData(inboxesQuery.queryKey, [])
  queryClient.setQueryData(conversationKeys.messages('c1'), { messages: [], total: 0 })
  kept = null
  jest.spyOn(api, 'delete').mockImplementation(async () => (kept = null))
  post.mockImplementation(async (path, body) => {
    if (path === MESSAGES) return accepted(body as Record<string, unknown>)
    kept = path === DRAFT ? (body as typeof kept) : kept
  })
})

afterEach(async () => {
  await settled()
  useOutbox.getState().messages.forEach(({ echoId }) => discardOutgoing(echoId))
  await settled()
  queryClient.clear()
  useDrafts.setState({ contents: {}, open: {}, last: {} })
  useToasts.setState({ items: [] })
  post.mockReset()
  get.mockReset()
  jest.useRealTimers()
})

describe('what is sent', () => {
  test('an answer by WhatsApp goes once, as HTML, with what it quotes, and empties the field', async () => {
    write({ text: 'Bom dia, *João*' })
    const quote = { uuid: 'q1', from: 'contact' as const, text: 'Oi' }
    expect(await sendContent({ conversation, kind: 'reply', quote })).toBe(true)
    expect(contentOf(reply).text).toBe('')
    expect(useOutbox.getState().messages).toMatchObject([
      { text: 'Bom dia, *João*', private: false, state: 'sending', replyTo: quote }
    ])
    await settled()
    expect(bodies()).toEqual([
      {
        sender_type: 'agent',
        private: false,
        message: '<p>Bom dia, <strong>João</strong></p>',
        attachments: [],
        echo_id: expect.stringMatching(/^pending-\d+-\d+$/),
        reply_to: 'q1'
      }
    ])
    expect(useOutbox.getState().messages).toEqual([])
    expect(thread()).toHaveLength(1)
  })

  test('a private note says who it names, and carries no mark of its own', async () => {
    const ana = mentionToken({ id: 12, type: 'agent' }, 'Ana Lima')
    write({ text: '@Ana Lima pode ver?', tokens: [ana] }, note)
    await sendContent({ conversation, kind: 'private_note' })
    await settled()
    expect(bodies()).toEqual([
      {
        sender_type: 'agent',
        private: true,
        message: `<p>${ana.html} pode ver?</p>`,
        attachments: [],
        mentions: [{ id: 12, type: 'agent' }]
      }
    ])
  })

  test('an e-mail says from whom and to whom', async () => {
    const email = { ...conversation, inbox_channel: 'email' } as Conversation
    write({ text: 'Segue.', files: [photo, contract] }, slotOf(email, 'reply'))
    await sendContent({
      conversation: email,
      kind: 'reply',
      recipients: {
        from: 'contato@escritorio.invalid',
        to: 'beatriz@cliente.invalid',
        cc: 'a@b.invalid, c@d.invalid',
        bcc: ''
      }
    })
    await settled()
    expect(bodies()).toMatchObject([
      {
        attachments: [11, 12],
        to: ['beatriz@cliente.invalid'],
        cc: ['a@b.invalid', 'c@d.invalid'],
        bcc: [],
        send_from: 'contato@escritorio.invalid'
      }
    ])
  })

  test('WhatsApp takes one file per message, with the text on the first', async () => {
    write({ text: 'Segue', files: [photo, contract] })
    await sendContent({ conversation, kind: 'reply', quote: { uuid: 'q1' } })
    await settled()
    expect(bodies()).toMatchObject([
      { message: '<p>Segue</p>', attachments: [11], reply_to: 'q1' },
      { message: '', attachments: [12] }
    ])
    expect(bodies()[1]).not.toHaveProperty('reply_to')
  })

  test('an audio takes no caption, so the text goes before it', () => {
    const content = { text: 'Ouça', tokens: [], files: [audio, photo] }
    expect(
      partsOf(content, '<p>Ouça</p>', true).map((part) => part.files.map(({ name }) => name))
    ).toEqual([[], ['recado.m4a'], ['foto.jpg']])
    expect(partsOf(content, '<p>Ouça</p>', false)).toHaveLength(1)
  })

  test('messages leave in the order they were written', async () => {
    const answer = holdAnswer()
    write({ text: 'Primeira' })
    await sendContent({ conversation, kind: 'reply' })
    write({ text: 'Segunda' })
    await sendContent({ conversation, kind: 'reply' })
    await settled()
    expect(bodies().map(({ message }) => message)).toEqual(['<p>Primeira</p>'])
    answer()
    await settled()
    expect(bodies().map(({ message }) => message)).toEqual(['<p>Primeira</p>', '<p>Segunda</p>'])
  })
})

describe('what stops it', () => {
  test('nothing goes without something to send, or without permission', async () => {
    expect(await sendContent({ conversation, kind: 'reply' })).toBe(false)
    write({ text: 'Oi' })
    signInAs(['messages:write_private'])
    expect(await sendContent({ conversation, kind: 'reply' })).toBe(false)
    expect(post).not.toHaveBeenCalled()
  })

  test('after 24 hours, only with a linked phone, and the text stays', async () => {
    const closed = { ...conversation, contact_last_inbound_at: ago(25 * HOUR) }
    const linked = (ready: boolean, code?: string) =>
      queryClient.setQueryData(linkedQuery(1).queryKey, { ready, code, auto_resume: true } as never)
    write({ text: 'Oi' })

    linked(false, 'unlinked')
    expect(await sendContent({ conversation: closed, kind: 'reply' })).toBe(false)
    expect(toasts()[0]).toBe(
      'A janela de resposta de 24 horas foi fechada. Envie um modelo aprovado.'
    )
    linked(false, 'hourly_limit')
    expect(await sendContent({ conversation: closed, kind: 'reply' })).toBe(false)
    expect(toasts()[1]).toContain('O limite de novos contatos por hora')
    expect(contentOf(reply).text).toBe('Oi')

    linked(true)
    expect(await sendContent({ conversation: closed, kind: 'reply' })).toBe(true)
  })

  test('a private note is not held by the window', async () => {
    write({ text: 'Oi' }, note)
    const closed = { ...conversation, contact_last_inbound_at: null }
    expect(await sendContent({ conversation: closed, kind: 'private_note' })).toBe(true)
  })

  test('the limits of WhatsApp are said before anything leaves', async () => {
    write({ text: 'a'.repeat(1025), files: [photo] })
    expect(await sendContent({ conversation, kind: 'reply' })).toBe(false)
    expect(toasts()[0]).toContain('1024 caracteres')
    write({ files: [] })
    expect(await sendContent({ conversation, kind: 'reply' })).toBe(true)
  })

  test('an inbox that asks for tags warns when there is none', async () => {
    // The question leaves the screen with an animation.
    jest.useRealTimers()
    await renderUi(<View />)
    queryClient.setQueryData(inboxesQuery.queryKey, [
      { id: 1, prompt_tags_on_reply: true }
    ] as never)
    write({ text: 'Oi' })
    const answer = jest.fn()
    await act(async () => void sendContent({ conversation, kind: 'reply' }).then(answer))
    expect(screen.getByText('Nenhuma etiqueta nesta conversa')).toBeTruthy()
    expect(post).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar mesmo assim' }))
    await waitFor(() => expect(answer).toHaveBeenCalledWith(true))
    jest.useFakeTimers()
  })
})

describe('when the server refuses', () => {
  const refusal = () => new ApiError('input', 'A caixa de entrada está desativada', { status: 400 })

  test('the text and the quote go back to the field, and nothing stays in the thread', async () => {
    post.mockRejectedValue(refusal())
    write({ text: 'Oi' })
    await sendContent({ conversation, kind: 'reply', quote: { uuid: 'q1' } })
    await settled()
    expect(contentOf(reply)).toMatchObject({ text: 'Oi', replyTo: { uuid: 'q1' } })
    expect(useOutbox.getState().messages).toEqual([])
    expect(toasts()).toEqual(['A caixa de entrada está desativada'])
  })

  test('only what did not go comes back', async () => {
    post
      .mockImplementationOnce(async (_, body) => accepted(body as never))
      .mockRejectedValueOnce(refusal())
    write({ text: 'Segue', files: [photo, contract] })
    await sendContent({ conversation, kind: 'reply' })
    await settled()
    expect(contentOf(reply)).toMatchObject({ text: '', files: [{ name: 'contrato.pdf' }] })
    expect(thread()).toHaveLength(1)
  })

  test('a note goes with all its files, and all of them come back', async () => {
    post.mockRejectedValue(refusal())
    write({ text: 'Segue a documentação', files: [photo, contract] }, note)
    await sendContent({ conversation, kind: 'private_note' })
    await settled()
    expect(bodies()).toHaveLength(1)
    expect(contentOf(note).files).toEqual([photo, contract])
    expect(useOutbox.getState().messages).toEqual([])
  })

  test('with something else in the field, it waits in the thread for the person', async () => {
    post.mockRejectedValueOnce(refusal())
    write({ text: 'Oi' })
    await sendContent({ conversation, kind: 'reply' })
    write({ text: 'Outra coisa' })
    await settled()
    const [failed] = useOutbox.getState().messages
    expect(failed).toMatchObject({
      text: 'Oi',
      state: 'failed',
      error: 'A caixa de entrada está desativada'
    })
    expect(contentOf(reply).text).toBe('Outra coisa')

    await act(() => retryOutgoing(failed!.echoId))
    await settled()
    expect(bodies()).toHaveLength(2)
    expect(useOutbox.getState().messages).toEqual([])
  })

  test('without a network it is said at once, and nothing is left waiting to go by itself', async () => {
    post.mockRejectedValue(new ApiError('offline', 'Sem conexão com a internet. Nada foi enviado.'))
    write({ text: 'Oi' })
    await sendContent({ conversation, kind: 'reply' })
    await settled()
    expect(contentOf(reply).text).toBe('Oi')
    expect(bodies()).toHaveLength(1)
  })
})

describe('when the connection drops after it left', () => {
  const sendAndDrop = async (kind: 'reply' | 'private_note' = 'reply') => {
    post.mockRejectedValueOnce(dropped())
    write({ text: 'Oi' }, slotOf(conversation, kind))
    await sendContent({ conversation, kind })
    await act(() => jest.advanceTimersByTimeAsync(0))
    return useOutbox.getState().messages[0]!
  }

  test('the thread is read, and the message that arrived is not sent again', async () => {
    get.mockImplementation(async () => ({ results: [accepted(bodies()[0]!)] }))
    expect((await sendAndDrop()).state).toBe('uncertain')
    expect(contentOf(reply).text).toBe('')
    await settled()
    expect(useOutbox.getState().messages).toEqual([])
    expect(thread()).toHaveLength(1)
    expect(bodies()).toHaveLength(1)
  })

  test('a note is recognised by its text', async () => {
    get.mockImplementation(async () => ({ results: [accepted(bodies()[0]!)] }))
    await sendAndDrop('private_note')
    await settled()
    expect(useOutbox.getState().messages).toEqual([])
  })

  test('a note with only a file is not taken for the one sent just before', async () => {
    const kind = 'private_note'
    write({ files: [photo] }, note)
    await sendContent({ conversation, kind })
    await settled()
    const first = { ...thread()[0]!, attachments: [{ uuid: 'u11' }] }
    post.mockRejectedValueOnce(dropped())
    get.mockResolvedValue({ results: [first] })
    write({ files: [contract] }, note)
    await sendContent({ conversation, kind })
    await settled()
    expect(useOutbox.getState().messages).toMatchObject([
      { state: 'failed', files: [{ name: 'contrato.pdf' }] }
    ])
  })

  test('one that did not arrive waits for the person, who may send or forget it', async () => {
    get.mockResolvedValue({ results: [] })
    const { echoId } = await sendAndDrop()
    await settled()
    expect(useOutbox.getState().messages).toMatchObject([
      { state: 'failed', error: 'A conexão caiu e a mensagem não foi enviada.' }
    ])
    expect(bodies()).toHaveLength(1)

    await act(() => retryOutgoing(echoId))
    expect(get).toHaveBeenCalledTimes(2)
    expect(bodies()).toHaveLength(2)
    await settled()
    expect(useOutbox.getState().messages).toEqual([])
  })

  test('while nobody knows, it stays uncertain, and sending again looks for it first', async () => {
    get.mockRejectedValue(dropped())
    const { echoId } = await sendAndDrop()
    await settled()
    await act(() => retryOutgoing(echoId))
    expect(useOutbox.getState().messages[0]!.state).toBe('uncertain')
    expect(bodies()).toHaveLength(1)

    get.mockImplementation(async () => ({ results: [accepted(bodies()[0]!)] }))
    await act(() => retryOutgoing(echoId))
    await settled()
    expect(bodies()).toHaveLength(1)
    expect(useOutbox.getState().messages).toEqual([])
  })

  test('what came after it is not sent on top of the doubt', async () => {
    get.mockRejectedValue(dropped())
    post.mockRejectedValueOnce(dropped())
    write({ text: 'Segue', files: [photo, contract] })
    await sendContent({ conversation, kind: 'reply' })
    await settled()
    expect(bodies()).toHaveLength(1)
    expect(useOutbox.getState().messages.map(({ state }) => state)).toEqual(['uncertain', 'failed'])
  })

  test('it is looked for again when the connection comes back', async () => {
    get.mockRejectedValueOnce(dropped())
    await sendAndDrop()
    await settled()
    expect(useOutbox.getState().messages).toMatchObject([{ state: 'uncertain' }])

    get.mockImplementation(async () => ({ results: [accepted(bodies()[0]!)] }))
    events.emit('reconnected')
    await settled()
    expect(useOutbox.getState().messages).toEqual([])
    expect(thread()).toHaveLength(1)
    expect(bodies()).toHaveLength(1)
  })

  test('one that a slow server wrote after it was given up is found all the same', async () => {
    get.mockResolvedValueOnce({ results: [] })
    const { echoId } = await sendAndDrop()
    await settled()
    expect(useOutbox.getState().messages).toMatchObject([{ state: 'failed' }])

    get.mockImplementation(async () => ({ results: [accepted(bodies()[0]!)] }))
    events.emit('new_message', { echo_id: echoId })
    await settled()
    expect(useOutbox.getState().messages).toEqual([])
    expect(bodies()).toHaveLength(1)
  })

  test('one that was refused afterwards goes on saying why', async () => {
    get.mockResolvedValue({ results: [] })
    const { echoId } = await sendAndDrop()
    await settled()
    post.mockRejectedValueOnce(new ApiError('input', 'Recusada', { status: 400 }))
    await act(() => retryOutgoing(echoId))
    events.emit('reconnected')
    await settled()
    expect(useOutbox.getState().messages).toMatchObject([{ state: 'failed', error: 'Recusada' }])
  })

  test('asked for again at once, it is not said to be lost while it goes', async () => {
    get.mockResolvedValue({ results: [] })
    const { echoId } = await sendAndDrop()
    const answer = holdAnswer()
    await act(async () => void retryOutgoing(echoId))
    await settled()
    expect(bodies()).toHaveLength(2)
    expect(useOutbox.getState().messages).toMatchObject([{ state: 'sending' }])
    answer()
  })
})

// iOS may close the app at any moment. The draft on the server is what is left.
describe('what is kept while the server does not have the message', () => {
  const send = (kind: 'reply' | 'private_note' = 'reply') => sendContent({ conversation, kind })
  const outgoing = () => useOutbox.getState().messages.map(({ echoId }) => echoId)

  test('everything while it goes, and nothing once it is there', async () => {
    const answer = holdAnswer()
    const macro = { id: 5, actions: [{ type: 'add_tags', value: ['acordo'], display_value: [] }] }
    write({ text: 'Segue', files: [photo], macro })
    await send()
    await settled()
    expect(contentOf(reply).text).toBe('')
    expect(kept).toMatchObject({
      content: '<p>Segue</p>',
      meta: { macro_id: 5, attachments: [{ id: 11 }] }
    })
    answer()
    await settled()
    expect(kept).toBeNull()
  })

  test('a message without an answer, until it is found or the person gives up on it', async () => {
    post.mockRejectedValueOnce(dropped())
    get.mockRejectedValue(dropped())
    write({ text: 'Oi' }, note)
    await send('private_note')
    await settled()
    expect(kept).toMatchObject({ content: '<p>Oi</p>' })
    outgoing().forEach(discardOutgoing)
    await settled()
    expect(kept).toBeNull()
  })

  test('one that did not arrive, until it is sent again', async () => {
    post.mockRejectedValueOnce(dropped())
    get.mockResolvedValue({ results: [] })
    write({ text: 'Oi' })
    await send()
    await settled()
    expect(kept).toMatchObject({ content: '<p>Oi</p>' })
    await act(() => retryOutgoing(outgoing()[0]!))
    await settled()
    expect(kept).toBeNull()
  })

  test('only the parts that are not there, in the order they were written', async () => {
    get.mockResolvedValue({ results: [] })
    post
      .mockImplementationOnce(async (_, body) => accepted(body as never))
      .mockRejectedValueOnce(dropped())
    write({ text: 'Segue', files: [photo, contract] })
    await send()
    write({ text: 'Chegou?' })
    await send()
    await settled()
    expect(kept).toMatchObject({ content: '', meta: { attachments: [{ id: 12 }] } })
  })

  test('what waits for another one to go, and what is being written after it', async () => {
    const answer = holdAnswer()
    write({ text: 'Primeira' })
    await send()
    write({ text: 'Segunda' })
    await send()
    write({ text: 'Terceira' })
    await settled()
    expect(kept).toMatchObject({ content: '<p>Primeira</p><p>Segunda</p><p>Terceira</p>' })
    expect(contentOf(reply).text).toBe('Terceira')
    answer()
    await settled()
    expect(kept).toMatchObject({ content: '<p>Terceira</p>' })
  })

  test('one that was refused with something else in the field, until it is thrown away', async () => {
    post.mockRejectedValueOnce(new ApiError('input', 'Recusada', { status: 400 }))
    write({ text: 'Oi' })
    await send()
    write({ text: 'Outra coisa' })
    await settled()
    expect(kept).toMatchObject({ content: '<p>Oi</p><p>Outra coisa</p>' })
    outgoing().forEach(discardOutgoing)
    await settled()
    expect(kept).toMatchObject({ content: '<p>Outra coisa</p>' })
  })

  test('one that came back to the field, once', async () => {
    post.mockImplementation(async (path, body) => {
      if (path === MESSAGES) throw new ApiError('input', 'Recusada', { status: 400 })
      kept = body as typeof kept
    })
    write({ text: 'Segue', files: [photo, contract] })
    await send()
    await settled()
    expect(contentOf(reply).text).toBe('Segue')
    expect(kept).toMatchObject({
      content: '<p>Segue</p>',
      meta: { attachments: [{ id: 11 }, { id: 12 }] }
    })
    expect(post.mock.calls.filter(([path]) => path === DRAFT)).toHaveLength(1)
  })
})
