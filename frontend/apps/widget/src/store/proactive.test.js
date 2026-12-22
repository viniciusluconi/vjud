// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import api from '@widget/api/index.js'
import { useProactiveStore } from './proactive.js'

vi.mock('@widget/api/index.js', () => ({ default: { nextCampaign: vi.fn(), campaignEvent: vi.fn() } }))
vi.mock('@widget/store/widget.js', () => ({ useWidgetStore: () => ({ config: { has_campaigns: true }, isOpen: false, navigateToChat: vi.fn() }) }))
vi.mock('@widget/store/chat.js', () => ({ useChatStore: () => ({ getConversations: [], setCurrentConversation: vi.fn() }) }))

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  window.history.replaceState({}, '', '/?parent_origin=https://example.com')
})

describe('campaign delivery', () => {
  test('sends the requested page URL with a delayed response', async () => {
    const store = useProactiveStore()
    store.setBrowserKey('00000000-0000-4000-8000-000000000001')
    store.setSessionKey('00000000-0000-4000-8000-000000000002')
    let resolve
    api.nextCampaign.mockImplementationOnce(() => new Promise(done => { resolve = done }))
    const post = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {})
    const delivery = { id: 'delivery' }

    const request = store.next({ url: 'https://example.com/pricing' }, 7 /* pageGeneration */)
    resolve({ data: { data: delivery } })
    await request

    expect(post).toHaveBeenCalledWith({
      type: 'SHOW_CAMPAIGN', delivery, url: 'https://example.com/pricing', pageGeneration: 7
    }, 'https://example.com')
    await store.event('dropped', delivery.id)
    expect(store.invitation).toBeNull()
    expect(api.campaignEvent).not.toHaveBeenCalled()
  })
})

describe('campaign reply chips', () => {
  const show = async store => {
    store.setBrowserKey('00000000-0000-4000-8000-000000000001')
    vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {})
    const delivery = { id: 'delivery', snapshot: { message: 'Oi', quick_replies: ['Ver planos', 'Falar com o time'] } }
    api.nextCampaign.mockResolvedValueOnce({ data: { data: delivery } })
    await store.next({ url: 'https://example.com/' }, 1 /* pageGeneration */)
    return delivery
  }

  test('queues the clicked chip once the invitation is opened', async () => {
    const store = useProactiveStore()
    const delivery = await show(store)

    await store.event('opened', delivery.id, 'Ver planos')

    expect(store.pending).toEqual(delivery)
    expect(store.queuedReply).toBe('Ver planos')
    expect(store.takeQueuedReply()).toBe('Ver planos')
    expect(store.queuedReply).toBe('')
  })

  test('ignores a reply the campaign does not offer', async () => {
    const store = useProactiveStore()
    const delivery = await show(store)

    await store.event('opened', delivery.id, 'Texto inventado')

    expect(store.pending).toEqual(delivery)
    expect(store.queuedReply).toBe('')
  })
})
