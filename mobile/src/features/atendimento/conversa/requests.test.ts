import { QueryObserver } from '@tanstack/react-query'

import { api } from '@/api/client'
import { ApiError } from '@/api/errors'
import { queryClient } from '@/api/queries'
import type { AISuggestion, Message } from '@/api/types/atendimento'
import { useToasts } from '@/ui/toast'
import { findMessage, receiveUpdate, threadQuery } from './messages'
import { decideSuggestion, deleteNote, react, retry, transcribe } from './requests'
import { answer, CONVERSATION, ME, message } from './testMessages'

const get = jest.spyOn(api, 'get')
const post = jest.spyOn(api, 'post')
const put = jest.spyOn(api, 'put')
const remove = jest.spyOn(api, 'delete')

const PATH = `/api/v1/conversations/${CONVERSATION}/messages`
const refused = new ApiError('server', 'O WhatsApp não aceitou a reação.', { status: 400 })
const lost = new ApiError('timeout', 'O servidor não respondeu.', { uncertain: true })

const show = (messages: Message[]) =>
  queryClient.setQueryData(threadQuery(CONVERSATION).queryKey, {
    messages,
    total: messages.length
  })
const shown = (uuid: string) => findMessage(CONVERSATION, uuid)!
const emojis = (uuid: string) => shown(uuid).meta.reactions?.map(({ emoji }) => emoji)

beforeEach(() => {
  jest.resetAllMocks()
  useToasts.setState({ items: [] })
})
afterEach(() => queryClient.clear())

describe('a reaction', () => {
  const ofContact = { emoji: '👍', from: 'contact' as const, at: '2026-12-22T12:00:00Z' }
  const ofColleague = {
    emoji: '🙏',
    from: 'agent' as const,
    user_id: 9,
    at: '2026-12-22T12:00:00Z'
  }

  test('is seen at once and asked for one time', async () => {
    const received = message({ id: 1, meta: { reactions: [ofContact] } })
    show([received])
    post.mockResolvedValue(undefined)
    const asking = react(received, '❤️', ME)
    expect(emojis('m1')).toEqual(['👍', '❤️'])
    await asking
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith(`${PATH}/m1/reaction`, { emoji: '❤️' })
  })

  test('that is refused gives its place back to the one that was there, and keeps what the contact did', async () => {
    const received = message({ id: 1, meta: { reactions: [ofColleague] } })
    show([received])
    post.mockImplementation(async () => {
      receiveUpdate(CONVERSATION, 'm1', {
        meta: { reactions: [ofContact, { ...ofColleague, emoji: '❤️' }] }
      })
      throw refused
    })
    expect(await react(received, '❤️', ME)).toBe(false)
    expect(emojis('m1')).toEqual(['👍', '🙏'])
    expect(useToasts.getState().items).toMatchObject([{ text: refused.message }])
  })

  test('without an answer is not undone: the thread is read to know what happened', async () => {
    const received = message({ id: 1 })
    show([received])
    post.mockRejectedValue(lost)
    get.mockResolvedValue({
      results: [message({ id: 1, meta: { reactions: [ofColleague] } })],
      total: 1,
      page: 1,
      per_page: 30,
      total_pages: 1
    })
    const screen = new QueryObserver(queryClient, {
      ...threadQuery(CONVERSATION),
      staleTime: Infinity
    })
    const leave = screen.subscribe(() => undefined)
    await react(received, '❤️', ME)
    await new Promise((resolve) => setTimeout(resolve))
    leave()
    expect(post).toHaveBeenCalledTimes(1)
    expect(get).toHaveBeenCalledTimes(1)
    expect(emojis('m1')).toEqual(['🙏'])
  })
})

test('a message that failed is sent again, and is failed again when that is refused', async () => {
  const failed = answer({ id: 1, status: 'failed' })
  show([failed])
  put.mockRejectedValue(refused)
  const asking = retry(failed)
  expect(shown('m1').status).toBe('pending')
  await asking
  expect(put).toHaveBeenCalledWith(`${PATH}/m1/retry`)
  expect(shown('m1').status).toBe('failed')
})

test('a note that is deleted leaves the line the server writes in its place', async () => {
  const note = answer({ id: 1, private: true, content: '<p>Segredo</p>' })
  show([note])
  remove.mockResolvedValue({ content: 'Esta nota foi excluída' })
  await deleteNote(note)
  expect(remove).toHaveBeenCalledWith(`${PATH}/m1`)
  expect(shown('m1')).toMatchObject({
    content: 'Esta nota foi excluída',
    meta: { deleted_at: expect.any(String) }
  })
})

describe('the suggestion of the AI', () => {
  const pending: AISuggestion = { status: 'pending', items: [{ texto: 'Aceitar o acordo' }] }
  const accepted: AISuggestion = { ...pending, status: 'accepted', decided_by: 'Helena Duarte' }
  const note = answer({ id: 1, private: true, meta: { ai_suggestion: pending } })

  test('is decided once', async () => {
    show([note])
    post.mockResolvedValue({ meta: { ai_suggestion: accepted } })
    await decideSuggestion(note, true)
    expect(post).toHaveBeenCalledWith(`${PATH}/m1/ai-suggestion`, { accept: true })
    expect(shown('m1').meta.ai_suggestion).toEqual(accepted)
  })

  test('keeps what the AI did next, told before the answer', async () => {
    show([note])
    const applied = { ...accepted, applied_at: '2026-12-22T12:05:00Z', result: 'sent' as const }
    post.mockImplementation(async () => {
      receiveUpdate(CONVERSATION, 'm1', { meta: { ai_suggestion: applied } })
      return { meta: { ai_suggestion: accepted } }
    })
    await decideSuggestion(note, true)
    expect(shown('m1').meta.ai_suggestion).toEqual(applied)
  })
})

test('the words of a recording that are ready before the answer are kept', async () => {
  const recording = message({ id: 1, content: '' })
  show([recording])
  post.mockImplementation(async () => {
    receiveUpdate(CONVERSATION, 'm1', {
      meta: { transcript: 'Bom dia', transcript_status: 'done' }
    })
    return { transcript_status: 'pending' }
  })
  await transcribe(recording)
  expect(post).toHaveBeenCalledWith(`${PATH}/m1/transcribe`)
  expect(shown('m1').meta).toMatchObject({ transcript: 'Bom dia', transcript_status: 'done' })
})
