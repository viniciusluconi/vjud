// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@widget/api/index.js', () => ({ default: {} }))

const { useChatStore } = await import('./chat.js')

const author = { id: 1, type: 'visitor' }
const message = (uuid, minute) => ({
  uuid,
  content: uuid,
  author,
  created_at: `2026-12-25T10:0${minute}:00Z`
})

describe('messages of the open conversation', () => {
  let chat

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-25T10:05:00Z') })
    setActivePinia(createPinia())
    chat = useChatStore()
    chat.setCurrentConversation({ uuid: 'c1' })
    chat.replaceMessages([message('first', 1)])
  })

  const shown = () => chat.getCurrentConversationMessages.map((m) => m.uuid)

  test('a message on its way survives a refresh', () => {
    const pending = chat.addPendingMessage('c1', 'Oi', 'visitor', 1)
    chat.replaceMessages([message('first', 1), message('reply', 2)])
    expect(shown()).toEqual(['first', 'reply', pending])

    chat.replaceMessage('c1', pending, message('second', 5))
    expect(shown()).toEqual(['first', 'reply', 'second'])
  })

  test('a message the refresh already brought is shown once', () => {
    const pending = chat.addPendingMessage('c1', 'Oi', 'visitor', 1)
    chat.replaceMessages([message('first', 1), message('second', 5)])
    chat.replaceMessage('c1', pending, message('second', 5))
    expect(shown()).toEqual(['first', 'second'])
  })

  test('a sent message appears even when nothing was holding its place', () => {
    chat.replaceMessage('c1', 'pending-1', message('second', 5))
    expect(shown()).toEqual(['first', 'second'])
  })

  test('a message is changed in place', () => {
    chat.replaceMessage('c1', 'first', { ...message('first', 1), meta: { csat_submitted: true } })
    expect(chat.getCurrentConversationMessages).toHaveLength(1)
    expect(chat.getCurrentConversationMessages[0].meta.csat_submitted).toBe(true)
  })
})
