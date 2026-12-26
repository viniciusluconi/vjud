import { describe, expect, it, vi } from 'vitest'
import { forwardMessages } from './forwardMessages'

const messages = ['m1', 'm2'].map((uuid) => ({ conversationUUID: 'from', message: { uuid } }))
const arrived = async (_, __, chats) => chats.map((uuid) => ({ conversation_uuid: uuid, ok: true }))

describe('forwardMessages', () => {
  it('sends each message to every chat, in order', async () => {
    const forward = vi.fn(arrived)
    await expect(forwardMessages(messages, ['a', 'b'], new Set(), forward)).resolves.toEqual({ sent: 2, error: undefined })
    expect(forward.mock.calls).toEqual([
      ['from', 'm1', ['a', 'b']],
      ['from', 'm2', ['a', 'b']]
    ])
  })

  it('sends only what is missing when a request failed halfway', async () => {
    const delivered = new Set()
    const forward = vi.fn(arrived).mockImplementationOnce(arrived).mockRejectedValueOnce(new Error('offline'))
    await expect(forwardMessages(messages, ['a', 'b'], delivered, forward)).rejects.toThrow('offline')
    forward.mockClear()
    // Another chat was picked before trying again.
    await expect(forwardMessages(messages, ['a', 'b', 'c'], delivered, forward)).resolves.toMatchObject({ sent: 3 })
    expect(forward.mock.calls).toEqual([
      ['from', 'm1', ['c']],
      ['from', 'm2', ['a', 'b', 'c']]
    ])
  })

  it('stops in a chat that refused a message, so that the next ones do not arrive before it', async () => {
    const delivered = new Set()
    const forward = vi.fn(arrived).mockResolvedValueOnce([
      { conversation_uuid: 'a', ok: true },
      { conversation_uuid: 'b', ok: false, error: 'Window closed' }
    ])
    await expect(forwardMessages(messages, ['a', 'b'], delivered, forward)).resolves.toEqual({ sent: 1, error: 'Window closed' })
    expect(forward.mock.calls[1]).toEqual(['from', 'm2', ['a']])

    forward.mockClear()
    await expect(forwardMessages(messages, ['a', 'b'], delivered, forward)).resolves.toMatchObject({ sent: 2 })
    expect(forward.mock.calls).toEqual([
      ['from', 'm1', ['b']],
      ['from', 'm2', ['b']]
    ])
  })
})
