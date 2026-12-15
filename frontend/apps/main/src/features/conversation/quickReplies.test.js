import { describe, expect, it, vi } from 'vitest'
import { createQuickReplySource, filterQuickReplies, shortcutName } from './quickReplies'

const reply = (id, name) => ({ id, name, actions: [], has_message_content: true })

describe('filterQuickReplies', () => {
  const replies = [reply(1, 'Boleto'), reply(2, 'Acordo boleto'), reply(3, 'Saudação')]

  it('keeps every reply for an empty shortcut', () => {
    expect(filterQuickReplies(replies, '')).toEqual(replies)
  })

  it('puts shortcuts that start with the text before those that only contain it', () => {
    expect(filterQuickReplies(replies, 'bol').map((r) => r.id)).toEqual([1, 2])
  })

  it('ignores case and accents', () => {
    expect(filterQuickReplies(replies, 'SAUDA').map((r) => r.id)).toEqual([3])
    expect(filterQuickReplies([reply(4, 'Saudacao')], 'saudação').map((r) => r.id)).toEqual([4])
  })

  it('matches names saved with their own "/" by what comes after it', () => {
    const slashed = [reply(5, '/acordo'), reply(6, '/novo acordo')]
    expect(filterQuickReplies(slashed, 'aco').map((r) => r.id)).toEqual([5, 6])
    expect(shortcutName(slashed[0])).toBe('acordo')
    expect(shortcutName(reply(7, 'boleto'))).toBe('boleto')
  })
})

describe('createQuickReplySource', () => {
  it('narrows a complete list without asking the server again', async () => {
    const search = vi.fn().mockResolvedValue({ replies: [reply(1, 'Oi'), reply(2, 'Boleto')], complete: true })
    const find = createQuickReplySource(search)
    expect((await find('', 'replying')).map((r) => r.id)).toEqual([1, 2])
    expect((await find('bo', 'replying')).map((r) => r.id)).toEqual([2])
    expect(search).toHaveBeenCalledTimes(1)
    expect(search).toHaveBeenCalledWith('', 'replying')
  })

  it('asks again for another view or once the list is old', async () => {
    let time = 0
    const search = vi.fn().mockResolvedValue({ replies: [], complete: true })
    const find = createQuickReplySource(search, { ttl: 1000, now: () => time })
    await find('', 'replying')
    await find('', 'adding_private_note')
    time = 5000
    await find('', 'adding_private_note')
    expect(search).toHaveBeenCalledTimes(3)
  })

  it('searches the server once the list is cut at its limit', async () => {
    const search = vi.fn(async (query) =>
      query ? { replies: [reply(9, 'Zeta')], complete: true } : { replies: [reply(1, 'Oi')], complete: false }
    )
    const find = createQuickReplySource(search)
    expect((await find('', 'replying')).map((r) => r.id)).toEqual([1])
    expect((await find('ze', 'replying')).map((r) => r.id)).toEqual([9])
    expect(search).toHaveBeenLastCalledWith('ze', 'replying')
  })

  it('answers a late request with the newest one', async () => {
    const pending = {}
    const search = vi.fn((query) => {
      if (!query) return Promise.resolve({ replies: [], complete: false })
      return new Promise((resolve) => {
        pending[query] = () => resolve({ replies: [reply(query.length, query)], complete: true })
      })
    })
    const find = createQuickReplySource(search)
    const older = find('a', 'replying')
    await vi.waitFor(() => expect(pending.a).toBeDefined())
    const newer = find('ab', 'replying')
    await vi.waitFor(() => expect(pending.ab).toBeDefined())
    pending.ab()
    expect((await newer).map((r) => r.name)).toEqual(['ab'])
    pending.a()
    expect((await older).map((r) => r.name)).toEqual(['ab'])
  })

  it('forgets a failed list so the next "/" tries again', async () => {
    const search = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ replies: [reply(1, 'Oi')], complete: true })
    const find = createQuickReplySource(search)
    await expect(find('', 'replying')).rejects.toThrow('offline')
    expect((await find('', 'replying')).map((r) => r.id)).toEqual([1])
  })
})
