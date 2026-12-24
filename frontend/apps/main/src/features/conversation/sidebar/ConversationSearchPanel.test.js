// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'

const { searchMessages, goToMessage } = vi.hoisted(() => ({ searchMessages: vi.fn(), goToMessage: vi.fn() }))
vi.mock('@main/api', () => ({ default: { searchMessages } }))
vi.mock('@main/stores/conversation', () => ({
  useConversationStore: () => ({ currentContactName: 'Ana' })
}))
vi.mock('./useSharedFileOpener', () => ({ useSharedFileOpener: () => ({ goToMessage }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key) => key, locale: { value: 'pt-BR' } }) }))

import ConversationSearchPanel from './ConversationSearchPanel.vue'

let app
let host
const onClose = vi.fn()

const type = async (value) => {
  const input = host.querySelector('input')
  input.value = value
  input.dispatchEvent(new Event('input'))
  await nextTick()
}
const settle = async (ms = 0) => {
  await vi.advanceTimersByTimeAsync(ms)
  await nextTick()
}
const answer = (texts, extra = {}) => ({
  data: {
    data: {
      results: texts.map((text, i) => ({
        uuid: `${text}-${i}`,
        type: 'incoming',
        created_at: '2026-12-01T12:00:00Z',
        snippet: text
      })),
      has_more: false,
      next_cursor: '',
      ...extra
    }
  }
})

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  searchMessages.mockReset()
  goToMessage.mockReset()
  onClose.mockReset()
  host = document.createElement('div')
  document.body.append(host)
  app = createApp(ConversationSearchPanel, { conversationUuid: 'conv-1', onClose })
  app.config.globalProperties.$t = (key) => key
  app.mount(host)
})

afterEach(() => {
  app.unmount()
  host.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('search in one conversation', () => {
  it('searches only that conversation and opens the clicked match', async () => {
    searchMessages.mockResolvedValue(answer(['bom teste']))
    await type(' teste ')
    await settle(300)
    expect(searchMessages).toHaveBeenCalledWith(
      expect.objectContaining({ query: 'teste', conversation_uuid: 'conv-1' })
    )
    expect(host.querySelector('mark').textContent).toBe('teste')
    host.querySelector('li button').click()
    expect(goToMessage).toHaveBeenCalledWith('bom teste-0')
  })

  it('ignores the answer of an earlier search', async () => {
    let answerFirst
    searchMessages.mockReturnValueOnce(new Promise((resolve) => { answerFirst = resolve }))
    searchMessages.mockResolvedValueOnce(answer(['casa nova']))
    await type('ca')
    await settle(300)
    await type('casa')
    await settle(300)
    answerFirst(answer(['cano velho']))
    await settle()
    expect(host.querySelector('ul').textContent).toContain('casa nova')
    expect(host.querySelector('ul').textContent).not.toContain('cano velho')
  })

  it('says when nothing matches, and offers another try after an error', async () => {
    searchMessages.mockResolvedValueOnce(answer([]))
    await type('nada')
    await settle(300)
    expect(host.textContent).toContain('conversation.messageSearch.empty')
    searchMessages.mockRejectedValueOnce(new Error('offline'))
    await type('outro')
    await settle(300)
    expect(host.textContent).toContain('globals.terms.tryAgain')
  })

  it('clears the field with Escape, then closes', async () => {
    const escape = async () => {
      host.querySelector('input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await nextTick()
    }
    await type('teste')
    await escape()
    expect(host.querySelector('input').value).toBe('')
    expect(onClose).not.toHaveBeenCalled()
    await escape()
    expect(onClose).toHaveBeenCalledOnce()
  })
})
