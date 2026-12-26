import {
  canReply,
  capabilities,
  groupReactions,
  hasMenu,
  officeName,
  ownReaction,
  quoteOf,
  withOwnReaction
} from './messageActions'
import { answer, attachment, ME, message } from './testMessages'

const HOUR = 60 * 60 * 1000
const open = {
  inbox_channel: 'whatsapp' as const,
  contact_last_inbound_at: new Date(Date.now() - HOUR).toISOString()
}
const closed = { ...open, contact_last_inbound_at: new Date(Date.now() - 25 * HOUR).toISOString() }
const reader = { ...ME, permissions: ['messages:read'] }

describe('what a message allows', () => {
  test('everything, on WhatsApp within 24 hours of the last message of the contact', () => {
    expect(capabilities(message(), open, ME)).toEqual({
      replyAndReact: 'on',
      blocked: null,
      forward: true,
      copy: true,
      deleteNote: false
    })
  })

  test('after 24 hours it can only be copied and forwarded, and the menu says why', () => {
    expect(capabilities(message(), closed, ME)).toMatchObject({
      replyAndReact: 'off',
      blocked: 'conversation.forward.windowClosed',
      forward: true,
      copy: true
    })
  })

  test('WhatsApp only takes answers to what it knows', () => {
    const imported = message({ wa_linked: undefined })
    expect(capabilities(imported, open, ME).blocked).toBe('conversation.message.notLinked')
    const going = answer({ wa_linked: undefined })
    expect(capabilities(going, open, ME).blocked).toBe('conversation.message.notLinkedYet')
    expect(canReply(imported, open, ME)).toBe(false)
  })

  test('outside WhatsApp there is no answer to one message nor reaction', () => {
    const chat = { ...open, inbox_channel: 'livechat' as const }
    expect(capabilities(message(), chat, ME)).toMatchObject({
      replyAndReact: 'hidden',
      blocked: null,
      forward: true,
      copy: true
    })
  })

  test('who cannot answer the contact only copies', () => {
    expect(capabilities(message(), open, reader)).toEqual({
      replyAndReact: 'hidden',
      blocked: null,
      forward: false,
      copy: true,
      deleteNote: false
    })
  })

  test('a note is copied, and deleted by who wrote it or by an administrator', () => {
    const own = answer({ private: true })
    const other = answer({ private: true, sender_id: 9 })
    expect(capabilities(own, open, ME)).toMatchObject({
      replyAndReact: 'hidden',
      forward: false,
      copy: true,
      deleteNote: true
    })
    expect(capabilities(other, open, ME).deleteNote).toBe(false)
    expect(capabilities(other, open, { ...ME, roles: ['Admin'] }).deleteNote).toBe(true)
    expect(capabilities(own, open, reader).deleteNote).toBe(false)
  })

  test('a deleted note, and a photo that WhatsApp did not deliver, have nothing to copy or forward', () => {
    const deleted = answer({ private: true, meta: { deleted_at: '2026-12-22T12:00:00Z' } })
    expect(hasMenu(deleted, ME)).toBe(false)
    expect(capabilities(message({ content: '[image]' }), open, ME).forward).toBe(false)
  })

  test('a file alone is forwarded but has no text to copy', () => {
    const photo = message({ content: '', attachments: [attachment()] })
    expect(capabilities(photo, open, ME)).toMatchObject({ forward: true, copy: false })
  })

  test('what is still leaving the phone can only be copied', () => {
    const going = answer({ id: 0, uuid: 'pending-1', content: '<p>Oi</p>' })
    expect(capabilities(going, open, ME)).toMatchObject({
      replyAndReact: 'hidden',
      forward: false,
      copy: true
    })
  })
})

describe('the quote of a message', () => {
  test('keeps who wrote it and what it said', () => {
    expect(quoteOf(message({ id: 1, content: 'Oi *Ana*' }))).toEqual({
      uuid: 'm1',
      from: 'contact',
      author: 'Marcos Antunes',
      text: 'Oi *Ana*'
    })
    expect(quoteOf(answer({ id: 2, content: '<p>Oi, <strong>Marcos</strong></p>' }))).toMatchObject(
      {
        from: 'agent',
        user_id: 7,
        text: 'Oi, *Marcos*'
      }
    )
  })

  test('names the file it had', () => {
    const file = attachment({ name: 'contrato.pdf', content_type: 'application/pdf' })
    expect(quoteOf(message({ content: '', attachments: [file] }))).toMatchObject({
      media: 'document',
      file_name: 'contrato.pdf',
      text: ''
    })
    const sticker = attachment({ content_type: 'image/webp' })
    expect(quoteOf(message({ content: '', attachments: [sticker] })).media).toBe('sticker')
  })

  test('is cut as the server cuts it', () => {
    expect(quoteOf(message({ content: 'a'.repeat(400) })).text).toHaveLength(301)
  })
})

describe('reactions', () => {
  const reactions = [
    { emoji: '👍', from: 'contact' as const, at: '2026-12-22T12:00:00Z' },
    { emoji: '❤️', from: 'agent' as const, user_id: 9, at: '2026-12-22T12:01:00Z' }
  ]

  test('the office has one, which another takes the place of', () => {
    const [ofContact, ofOffice] = reactions
    const another = { ...ofOffice!, emoji: '😂', user_id: 7 }
    expect(withOwnReaction(reactions, another)).toEqual([ofContact, another])
    expect(withOwnReaction(reactions, undefined)).toEqual([ofContact])
    expect(ownReaction(message({ meta: { reactions } }))).toBe(ofOffice)
  })

  test('equal ones are counted together, in the order they came', () => {
    expect(groupReactions([...reactions, reactions[0]!])).toEqual([
      { emoji: '👍', count: 2 },
      { emoji: '❤️', count: 1 }
    ])
  })
})

test('the office is named as the person sees it', () => {
  expect(officeName({ id: 7, name: 'Helena Duarte' }, 7)).toBe('Você')
  expect(officeName({ id: 9, name: 'Bruno Alves' }, 7)).toBe('Bruno Alves')
  expect(officeName({ id: 1, name: 'System' }, 7)).toBe('WhatsApp Business')
  expect(officeName({}, 7)).toBe('WhatsApp Business')
})

describe('a file that is not saved here', () => {
  const missing = {
    type: 'document',
    filename: 'contrato.pdf',
    size: 120 * 1024 * 1024,
    reason: 'too_large'
  } as const

  test('has nothing to copy nor to forward, and is answered by what it was', () => {
    const content = 'Arquivo não guardado. Veja no celular.'
    const notice = message({ content, meta: { wa_media_missing: { ...missing, notice: true } } })
    expect(capabilities(notice, open, ME)).toMatchObject({
      replyAndReact: 'on',
      copy: false,
      forward: false
    })
    expect(hasMenu(notice, reader)).toBe(false)
    expect(quoteOf(notice)).toMatchObject({
      text: '',
      media: 'document',
      file_name: 'contrato.pdf'
    })
  })

  test('has a caption like any other text', () => {
    const captioned = message({
      content: 'Segue o contrato',
      meta: { wa_media_missing: missing }
    })
    expect(capabilities(captioned, open, ME)).toMatchObject({ copy: true, forward: true })
    expect(quoteOf(captioned).text).toBe('Segue o contrato')
  })
})
