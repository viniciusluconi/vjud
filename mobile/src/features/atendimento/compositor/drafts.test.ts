import { AppState } from 'react-native'

import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type { Conversation, Draft } from '@/api/types/atendimento'
import { events } from '@/realtime/events'
import { signInAs } from '../../../../testes/render'
import { draftsQuery } from '../queries'
import { htmlOf } from './content'
import {
  contentOf,
  edit,
  giveBack,
  hold,
  openDrafts,
  slotOf,
  startingKind,
  switchKind,
  take,
  useDrafts
} from './drafts'

const conversation = { uuid: 'c1', inbox_channel: 'whatsapp' } as Conversation
const reply = slotOf(conversation, 'reply')
const note = slotOf(conversation, 'private_note')
const PATH = '/api/v1/conversations/c1/draft'

// Registered when the file loads.
const [, onAppState] = jest
  .mocked(AppState.addEventListener)
  .mock.calls.find(([event]) => event === 'change')!

const post = jest.spyOn(api, 'post').mockResolvedValue(undefined)
const remove = jest.spyOn(api, 'delete').mockResolvedValue(true)

const draft = (content: string, change: Partial<Draft> = {}) =>
  ({ conversation_uuid: 'c1', type: 'reply', content, meta: {}, ...change }) as Draft
const onServer = (...drafts: Draft[]) => queryClient.setQueryData(draftsQuery.queryKey, drafts)
const saved = () => queryClient.getQueryData(draftsQuery.queryKey)!

/** Lets the draft be saved, and the answers arrive. */
const later = () => jest.advanceTimersByTimeAsync(600)

beforeEach(async () => {
  jest.useFakeTimers()
  signInAs(['messages:write', 'messages:write_private'])
  onServer()
  openDrafts('c1', 'reply')
})

afterEach(async () => {
  await later()
  useDrafts.setState({ contents: {}, open: {}, last: {} })
  // Without anything written here, leaving forgets what this phone knew.
  openDrafts('c1', 'reply')()
  await later()
  queryClient.clear()
  jest.clearAllMocks()
  jest.useRealTimers()
})

test('what is typed is saved once, a moment after the last letter', async () => {
  edit(reply, { text: 'Bom' })
  edit(reply, { text: 'Bom *dia*' })
  await later()
  expect(post).toHaveBeenCalledTimes(1)
  expect(post).toHaveBeenCalledWith(PATH, {
    type: 'reply',
    content: '<p>Bom <strong>dia</strong></p>',
    meta: {}
  })
  expect(saved()).toMatchObject([
    { conversation_uuid: 'c1', content: '<p>Bom <strong>dia</strong></p>' }
  ])
})

test('erasing everything deletes the draft, and only of that kind', async () => {
  onServer(draft('<p>Oi</p>'), draft('<p>Interno</p>', { type: 'private_note' }))
  edit(reply, { text: ' ' })
  await later()
  expect(remove).toHaveBeenCalledWith(PATH, undefined, { query: { type: 'reply' } })
  expect(saved()).toHaveLength(1)
})

test('a draft written in the web opens in the field, and goes back as it was while nobody touches it', async () => {
  const html = '<p><u>Prezada</u> Beatriz</p>'
  onServer(draft(html, { type: 'private_note' }))
  expect(contentOf(note).text).toBe('Prezada Beatriz')
  expect(htmlOf(contentOf(note), true)).toBe(html)
  edit(note, (content) => content)
  await later()
  expect(post).not.toHaveBeenCalled()

  edit(note, { text: 'Prezada Beatriz,' })
  expect(htmlOf(contentOf(note), true)).toBe('<p>Prezada Beatriz,</p>')
})

test('what could not be saved is sent again with the next change, or when the connection comes back', async () => {
  post.mockRejectedValueOnce(new Error('sem conexão')).mockRejectedValueOnce(new Error('ainda não'))
  edit(reply, { text: 'Oi' })
  await later()
  edit(reply, (content) => ({ ...content }))
  await later()
  expect(post).toHaveBeenCalledTimes(2)
  events.emit('reconnected')
  await later()
  expect(post).toHaveBeenCalledTimes(3)
  events.emit('reconnected')
  await later()
  expect(post).toHaveBeenCalledTimes(3)
})

test('leaving the conversation saves at once, and what is continued in the web counts when it opens again', async () => {
  const leave = openDrafts('c1', 'reply')
  edit(reply, { text: 'Oi' })
  leave()
  await jest.advanceTimersByTimeAsync(0)
  expect(post).toHaveBeenCalledTimes(1)
  await later()
  onServer(draft('<p>Oi, tudo bem?</p>'))
  expect(contentOf(reply).text).toBe('Oi, tudo bem?')
})

test('going to the background saves at once', async () => {
  edit(reply, { text: 'Oi' })
  onAppState('background')
  await jest.advanceTimersByTimeAsync(0)
  expect(post).toHaveBeenCalledTimes(1)
})

test('after the background it is as it was typed, down to the last space', async () => {
  const text = 'Bom dia, \n\n\nsegue o pedido: '
  edit(reply, { text })
  onAppState('background')
  await later()
  // The server only has the paragraphs.
  expect(useDrafts.getState().contents).toEqual({})
  expect(saved()).toMatchObject([{ content: '<p>Bom dia, </p><p>segue o pedido: </p>' }])
  expect(contentOf(reply).text).toBe(text)

  // One more space changes nothing of what the server has.
  edit(reply, { text: `${text} ` })
  onAppState('background')
  await later()
  expect(contentOf(reply).text).toBe(`${text} `)

  // Continued in the web, that is what counts.
  onServer(draft('<p>Bom dia, segue tudo.</p>'))
  expect(contentOf(reply).text).toBe('Bom dia, segue tudo.')
})

describe('what left the field', () => {
  const written = (text: string) => ({ html: `<p>${text}</p>`, files: [] })

  test('stays in the draft until it ends, because the app may be closed before', async () => {
    onServer(draft('<p>Oi</p>'))
    expect(take(reply).text).toBe('Oi')
    const release = hold(reply, written('Oi'))
    expect(contentOf(reply).text).toBe('')
    await later()
    expect(remove).not.toHaveBeenCalled()
    release()
    await later()
    expect(remove).toHaveBeenCalledTimes(1)
  })

  test('goes in the draft before what is written meanwhile, and comes out without it', async () => {
    edit(reply, { text: 'Primeira' })
    take(reply)
    const release = hold(reply, written('Primeira'))
    edit(reply, { text: 'Segunda' })
    await later()
    expect(saved()).toMatchObject([{ content: '<p>Primeira</p><p>Segunda</p>' }])
    release()
    await later()
    expect(saved()).toMatchObject([{ content: '<p>Segunda</p>' }])
  })

  test('does not come back to the field when the conversation is opened again', async () => {
    edit(reply, { text: 'Oi' })
    take(reply)
    const release = hold(reply, written('Oi'))
    openDrafts('c1', 'reply')()
    await later()
    expect(saved()).toHaveLength(1)
    expect(contentOf(reply).text).toBe('')
    release()
  })

  test('what was refused comes back, unless something else was written meanwhile', () => {
    edit(reply, { text: 'Oi' })
    const content = take(reply)
    expect(giveBack(reply, content)).toBe(true)
    expect(contentOf(reply).text).toBe('Oi')

    take(reply)
    edit(reply, { text: 'Outra' })
    expect(giveBack(reply, content)).toBe(false)
    expect(contentOf(reply).text).toBe('Outra')
  })
})

describe('what opens first', () => {
  test('where something is already written, and then what was used last', () => {
    expect(startingKind(conversation)).toBe('reply')
    onServer(draft('<p>Interno</p>', { type: 'private_note' }))
    expect(startingKind(conversation)).toBe('private_note')
    onServer(draft('<p>Oi</p>'), draft('<p>Interno</p>', { type: 'private_note' }))
    expect(startingKind(conversation)).toBe('reply')
    switchKind('c1', 'private_note')
    expect(startingKind(conversation)).toBe('private_note')
  })

  test('only what the person may send', () => {
    signInAs(['messages:write_private'])
    expect(startingKind(conversation)).toBe('private_note')
    signInAs(['messages:write'])
    onServer(draft('<p>Interno</p>', { type: 'private_note' }))
    expect(startingKind(conversation)).toBe('reply')
  })
})
