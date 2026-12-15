import { describe, expect, it } from 'vitest'
import { groupByMonth, isListedFile, linkHost, monthLabel, splitSharedFiles } from './sharedMedia'

const file = (uuid, contentType, createdAt = '2026-12-10T10:00:00Z') => ({
  message_uuid: `m-${uuid}`,
  created_at: createdAt,
  attachment: { uuid, name: uuid, content_type: contentType }
})

describe('splitSharedFiles', () => {
  it('puts pictures and videos under media and every other file under docs, in order', () => {
    const files = [
      file('photo', 'image/jpeg'),
      file('contract', 'application/pdf'),
      file('clip', 'video/mp4'),
      file('iphone', 'image/heic'),
      file('sheet', 'application/vnd.ms-excel')
    ]
    const { media, docs } = splitSharedFiles(files)
    expect(media.map((f) => f.attachment.uuid)).toEqual(['photo', 'clip'])
    expect(docs.map((f) => f.attachment.uuid)).toEqual(['contract', 'iphone', 'sheet'])
  })

  it('leaves out stickers, voice messages and audio, as WhatsApp does', () => {
    const files = [file('sticker', 'image/webp'), file('voice', 'audio/ogg; codecs=opus'), file('song', 'audio/mpeg')]
    expect(splitSharedFiles(files)).toEqual({ media: [], docs: [] })
    expect(files.some(isListedFile)).toBe(false)
  })
})

describe('monthLabel', () => {
  const now = new Date(2026, 11, 14)
  const labels = { now, locale: 'pt-BR', thisMonth: 'Este mês', lastMonth: 'Mês passado' }

  it('names this month and the last one', () => {
    expect(monthLabel(new Date(2026, 11, 1), labels)).toBe('Este mês')
    expect(monthLabel(new Date(2026, 10, 30), labels)).toBe('Mês passado')
  })

  it('counts last month across a new year', () => {
    expect(monthLabel(new Date(2026, 11, 31), { ...labels, now: new Date(2027, 0, 2) })).toBe('Mês passado')
  })

  it('names older months with their year, capitalized', () => {
    expect(monthLabel(new Date(2026, 9, 5), labels)).toBe('Outubro de 2026')
  })
})

describe('groupByMonth', () => {
  it('keeps the newest-first order inside and across months', () => {
    const now = new Date(2026, 11, 14)
    const items = [
      { id: 1, created_at: new Date(2026, 11, 12).toISOString() },
      { id: 2, created_at: new Date(2026, 11, 2).toISOString() },
      { id: 3, created_at: new Date(2026, 9, 20).toISOString() },
      { id: 4, created_at: 'not a date' }
    ]
    const groups = groupByMonth(items, { now, locale: 'en-US', thisMonth: 'This month' })
    expect(groups.map((g) => [g.label, g.items.map((i) => i.id)])).toEqual([
      ['This month', [1, 2]],
      ['October 2026', [3]]
    ])
  })
})

describe('linkHost', () => {
  it('names the site without "www."', () => {
    expect(linkHost('https://www.example.com/boleto?id=1')).toBe('example.com')
    expect(linkHost('not a url')).toBe('not a url')
  })
})
