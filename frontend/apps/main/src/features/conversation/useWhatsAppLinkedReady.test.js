import { describe, it, expect, vi, beforeEach } from 'vitest'
import { nextTick, ref } from 'vue'

vi.mock('@main/api', () => ({
  default: { getWhatsAppLinkedReady: vi.fn() }
}))

import api from '@main/api'
import {
  useWhatsAppLinkedReady,
  useWhatsAppLinkedStatus,
  whatsAppLinkedReady,
  whatsAppLinkedStatus,
  resetWhatsAppLinkedReady
} from './useWhatsAppLinkedReady.js'

const flush = () => new Promise((r) => setTimeout(r, 0))

describe('useWhatsAppLinkedReady', () => {
  beforeEach(() => {
    resetWhatsAppLinkedReady()
    api.getWhatsAppLinkedReady.mockReset()
  })

  it('follows the inbox and shares one request per inbox', async () => {
    api.getWhatsAppLinkedReady.mockImplementation((id) =>
      Promise.resolve({ data: { data: { ready: id === 1 } } })
    )
    const inboxId = ref(1)
    const ready = useWhatsAppLinkedReady(() => inboxId.value)
    await flush()
    expect(ready.value).toBe(true)
    expect(await whatsAppLinkedReady(1)).toBe(true)
    expect(api.getWhatsAppLinkedReady).toHaveBeenCalledTimes(1)

    inboxId.value = 2
    await nextTick()
    await flush()
    expect(ready.value).toBe(false)
  })

  it('treats a failed request as not ready', async () => {
    api.getWhatsAppLinkedReady.mockRejectedValue(new Error('403'))
    expect(await whatsAppLinkedReady(3)).toBe(false)
    expect(await whatsAppLinkedReady(undefined)).toBe(false)
    expect((await whatsAppLinkedStatus(3)).code).toBe('unlinked')
  })

  it('keeps why a restricted number does not send', async () => {
    api.getWhatsAppLinkedReady.mockResolvedValue({
      data: {
        data: {
          ready: false,
          allowed: false,
          code: 'temporary_ban',
          until: '2026-12-16T10:00:00Z',
          auto_resume: false
        }
      }
    })
    const status = useWhatsAppLinkedStatus(4)
    await flush()
    expect(status.value).toMatchObject({ ready: false, code: 'temporary_ban', auto_resume: false })
    expect(status.value.until).toBe('2026-12-16T10:00:00Z')
  })
})
