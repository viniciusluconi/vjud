// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  agentReaction,
  businessName,
  buildReplyRef,
  groupReactions,
  htmlToWhatsAppText,
  mediaKind,
  messageCapabilities,
  messagePlainText,
  withAgentReaction
} from './messageActions'

const openWindow = { inbox_channel: 'whatsapp', contact_last_inbound_at: new Date().toISOString() }
const closedWindow = {
  inbox_channel: 'whatsapp',
  contact_last_inbound_at: new Date(Date.now() - 25 * 3600 * 1000).toISOString()
}
const incoming = {
  uuid: 'm1',
  type: 'incoming',
  content_type: 'text',
  content: 'Oi *Ana*',
  wa_linked: true,
  attachments: [],
  meta: {},
  author: { first_name: 'Cliente', last_name: 'Teste' }
}

describe('messageCapabilities', () => {
  it('offers every action on a WhatsApp message while the window is open', () => {
    expect(messageCapabilities(incoming, openWindow)).toMatchObject({
      reply: true,
      react: true,
      forward: true,
      copy: true,
      blockedReason: ''
    })
  })

  it('keeps reply and reaction off for a message WhatsApp has no ID for', () => {
    const imported = { ...incoming, wa_linked: false }
    expect(messageCapabilities(imported, openWindow)).toMatchObject({
      reply: false,
      react: false,
      forward: true,
      blockedReason: 'notLinked'
    })
    const sending = { ...incoming, type: 'outgoing', status: 'sent', wa_linked: false }
    expect(messageCapabilities(sending, openWindow).blockedReason).toBe('notLinkedYet')
  })

  it('keeps reply and reaction off once the 24-hour window closes', () => {
    expect(messageCapabilities(incoming, closedWindow)).toMatchObject({
      reply: false,
      react: false,
      forward: true,
      blockedReason: 'windowClosed'
    })
  })

  it('offers nothing but copy on private notes, deleted and pending messages', () => {
    const note = { ...incoming, type: 'outgoing', private: true }
    expect(messageCapabilities(note, openWindow)).toMatchObject({ reply: false, react: false, forward: false, copy: true })
    const deleted = { ...incoming, meta: { deleted_at: '2026-12-14' } }
    expect(messageCapabilities(deleted, openWindow)).toMatchObject({ menu: false, copy: false })
    const pending = { ...incoming, uuid: 'pending-1-1', type: 'outgoing' }
    expect(messageCapabilities(pending, openWindow).forward).toBe(false)
  })

  it('downloads the files of any stored message, a note included', () => {
    const withFile = { ...incoming, attachments: [{ name: 'a.pdf', disposition: 'attachment' }] }
    expect(messageCapabilities(incoming, openWindow).download).toBe(false)
    expect(messageCapabilities(withFile, closedWindow).download).toBe(true)
    expect(messageCapabilities({ ...withFile, private: true }, openWindow).download).toBe(true)
    expect(messageCapabilities({ ...withFile, uuid: 'pending-1-1' }, openWindow).download).toBe(false)
    expect(messageCapabilities({ ...withFile, meta: { deleted_at: '2026-12-14' } }, openWindow).download).toBe(false)
  })

  it('does not forward a placeholder left by a failed media download', () => {
    const failed = { ...incoming, content: '[image]' }
    expect(messageCapabilities(failed, openWindow).forward).toBe(false)
  })
})

describe('message text', () => {
  it('writes editor HTML with WhatsApp marks, a line per paragraph', () => {
    expect(htmlToWhatsAppText('<p>Olá <strong>Ana</strong>,</p><p>segue o <em>boleto</em> <s>antigo</s></p>')).toBe(
      'Olá *Ana*,\n\nsegue o _boleto_ ~antigo~'
    )
    expect(htmlToWhatsAppText('<p>linha 1<br>linha 2</p>')).toBe('linha 1\nlinha 2')
    expect(htmlToWhatsAppText('<p></p>')).toBe('')
  })

  it('keeps text messages as they are', () => {
    expect(messagePlainText(incoming)).toBe('Oi *Ana*')
    expect(messagePlainText({ ...incoming, meta: { wa_unsupported: true } })).toBe('')
    expect(messagePlainText({ ...incoming, meta: { wa_media_missing: { reason: 'too_large', notice: true } } })).toBe('')
    // With a caption, the content is the contact's.
    expect(messagePlainText({ ...incoming, meta: { wa_media_missing: { reason: 'too_large' } } })).toBe('Oi *Ana*')
  })
})

describe('buildReplyRef', () => {
  it('keeps who wrote the message, its text and the kind of its file', () => {
    expect(buildReplyRef(incoming)).toEqual({ uuid: 'm1', from: 'contact', author: 'Cliente Teste', user_id: undefined, text: 'Oi *Ana*' })
    const photo = {
      ...incoming,
      type: 'outgoing',
      sender_id: 7,
      content: '',
      attachments: [{ name: 'a.jpg', content_type: 'image/jpeg' }]
    }
    expect(buildReplyRef(photo)).toMatchObject({ from: 'agent', user_id: 7, text: '', media: 'image' })
    const doc = { ...incoming, content: '', attachments: [{ name: 'contrato.pdf', content_type: 'application/pdf' }] }
    expect(buildReplyRef(doc)).toMatchObject({ media: 'document', file_name: 'contrato.pdf' })
  })

  it('names a file that did not arrive, without the notice of the app', () => {
    const quoted = (missing) => buildReplyRef({ ...incoming, content: 'Arquivo não guardado', meta: { wa_media_missing: missing } })
    expect(quoted({ type: 'document', filename: 'contrato.pdf', notice: true })).toMatchObject({ text: '', media: 'document', file_name: 'contrato.pdf' })
    // With a caption, the content is the contact's.
    expect(quoted({ type: 'image' })).toMatchObject({ text: 'Arquivo não guardado', media: 'image' })
  })

  it('cuts long text as the server does', () => {
    const long = { ...incoming, content: 'a'.repeat(400) }
    expect(buildReplyRef(long).text).toHaveLength(301)
  })
})

describe('mediaKind', () => {
  it('names files as WhatsApp quotes do', () => {
    expect(mediaKind([{ content_type: 'image/webp' }], false)).toBe('sticker')
    expect(mediaKind([{ content_type: 'image/webp' }], true)).toBe('image')
    expect(mediaKind([{ content_type: 'video/mp4' }], false)).toBe('video')
    expect(mediaKind([{ content_type: 'audio/ogg' }], false)).toBe('audio')
    expect(mediaKind([{ content_type: 'application/pdf' }], false)).toBe('document')
    expect(mediaKind([], false)).toBe('')
  })
})

describe('reactions', () => {
  const reactions = [
    { emoji: '👍', from: 'contact' },
    { emoji: '❤️', from: 'agent', user_id: 1 }
  ]

  it('groups reactions by emoji in the order they came', () => {
    expect(groupReactions(reactions).map((g) => [g.emoji, g.count])).toEqual([['👍', 1], ['❤️', 1]])
    expect(groupReactions([...reactions, { emoji: '👍', from: 'x' }])[0].count).toBe(2)
    expect(groupReactions(null)).toEqual([])
  })

  it('replaces only the business reaction, and takes it back with no emoji', () => {
    const user = { id: 2, first_name: 'Ana', last_name: 'Lima' }
    const replaced = withAgentReaction(reactions, '😂', user)
    expect(replaced.map((r) => [r.emoji, r.from])).toEqual([['👍', 'contact'], ['😂', 'agent']])
    expect(replaced[1]).toMatchObject({ user_id: 2, name: 'Ana Lima' })
    expect(withAgentReaction(reactions, '', user)).toEqual([{ emoji: '👍', from: 'contact' }])
    expect(agentReaction(reactions)).toBe('❤️')
    expect(agentReaction([])).toBe('')
  })
})

describe('businessName', () => {
  const labels = { you: 'Você', business: 'WhatsApp Business' }
  it('names the agent, a colleague or the business app', () => {
    expect(businessName({ userID: 3, authorID: 3, author: 'Ana Lima' }, labels)).toBe('Você')
    expect(businessName({ userID: 3, authorID: 4, author: 'Bruno' }, labels)).toBe('Bruno')
    expect(businessName({ userID: 3, authorID: 1, author: 'System' }, labels)).toBe('WhatsApp Business')
    expect(businessName({ userID: 3 }, labels)).toBe('WhatsApp Business')
  })
})
