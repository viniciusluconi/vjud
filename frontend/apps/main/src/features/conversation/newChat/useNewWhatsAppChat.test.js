import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../useWhatsAppLinkedReady.js', () => ({ whatsAppLinkedStatus: vi.fn() }))

import { whatsAppLinkedStatus } from '../useWhatsAppLinkedReady.js'
import { fetchLinkedInboxes, useNewWhatsAppChat } from './useNewWhatsAppChat.js'

const STATUS = {
  1: { ready: true, code: 'unlinked' }, // the server leaves the code out when it may send
  2: { ready: false, code: 'unlinked' },
  3: { ready: false, code: 'not_connected' },
  4: { ready: true }
}

describe('fetchLinkedInboxes', () => {
  beforeEach(() => whatsAppLinkedStatus.mockImplementation((id) => Promise.resolve(STATUS[id])))

  it('keeps enabled WhatsApp inboxes with a phone connected, even one that is blocked now', async () => {
    const found = await fetchLinkedInboxes([
      { id: 9, name: 'Site', channel: 'livechat' },
      { id: 1, name: 'A', channel: 'whatsapp' },
      { id: 2, name: 'Sem QR', channel: 'whatsapp' },
      { id: 3, name: 'C', channel: 'whatsapp', enabled: true },
      { id: 4, name: 'Desligada', channel: 'whatsapp', enabled: false }
    ])
    expect(found.map(({ id }) => id)).toEqual([1, 3])
    expect(whatsAppLinkedStatus).not.toHaveBeenCalledWith(9)
  })
})

describe('useNewWhatsAppChat', () => {
  it('starts on a number that can send and keeps the choice while it is there', () => {
    const chat = useNewWhatsAppChat()
    chat.setInboxes([{ id: 3, status: { ready: false } }, { id: 1, status: { ready: true } }])
    expect(chat.inboxId.value).toBe(1)
    chat.inboxId.value = 3
    chat.setInboxes([{ id: 1, status: { ready: true } }, { id: 3, status: { ready: false } }])
    expect(chat.inboxId.value).toBe(3)
    chat.setInboxes([{ id: 1, status: { ready: true } }])
    expect(chat.inboxId.value).toBe(1)
  })
})
