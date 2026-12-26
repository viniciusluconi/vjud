import { describe, expect, it } from 'vitest'
import { foundLine, lastLine } from './lastLine'

const t = (key) => key
const row = (info, last_message = 'Oi', rest = {}) => ({
  last_message,
  last_message_at: '2026-12-25T10:00:00Z',
  inbox_channel: 'whatsapp',
  last_message_info: info && { type: 'incoming', status: 'received', files: 0, ...info },
  ...rest
})
const outgoing = (info) => row({ type: 'outgoing', status: 'sent', ...info })
const file = (content_type, last_message, file_name = '') => row({ content_type, file_name, files: 1 }, last_message)
const labels = (conversation) => lastLine(conversation, t).signs.map((sign) => sign.label)
const looks = (conversation) => lastLine(conversation, t).signs.map((sign) => sign.class)

describe('the last message in the list', () => {
  it('shows only the text of what came in, and of a row without the details', () => {
    expect(lastLine(row({}), t)).toEqual({ signs: [], text: 'Oi' })
    expect(lastLine(row(null), t)).toEqual({ signs: [], text: 'Oi' })
    expect(lastLine(row({ type: 'activity' }, 'Ana marcou a conversa'), t).signs).toEqual([])
    expect(lastLine({}, t)).toEqual({ signs: [], text: '' })
  })

  it('tells how far a message written here got', () => {
    expect(labels(outgoing({}))).toEqual(['globals.terms.sent'])
    expect(labels(outgoing({ provider_status: 'delivered' }))).toEqual(['globals.terms.delivered'])
    expect(labels(outgoing({ provider_status: 'read' }))).toEqual(['globals.terms.read'])
    expect(looks(outgoing({ provider_status: 'read' }))[0]).toContain('chat-tick-read')
    expect(labels(outgoing({ status: 'pending' }))).toEqual(['conversation.message.sending'])
    expect(labels(outgoing({ status: 'failed', provider_status: 'failed' }))).toEqual(['conversation.message.notSent'])
  })

  it('knows by the last visit what a live chat contact has read', () => {
    const chat = (contact_last_seen_at) => ({ ...outgoing({}), inbox_channel: 'livechat', contact_last_seen_at })
    expect(labels(chat('2026-12-25T10:00:05Z'))).toEqual(['globals.terms.read'])
    expect(labels(chat('2026-12-25T09:00:00Z'))).toEqual(['globals.terms.sent'])
    expect(labels(chat(null))).toEqual(['globals.terms.sent'])
  })

  it('marks a private note with a lock, never with ticks', () => {
    expect(labels(outgoing({ private: true, provider_status: 'read' }))).toEqual(['globals.terms.privateNote'])
  })

  it('names the kind of file when there is no caption', () => {
    expect(lastLine(file('image/jpeg', 'globals.terms.image'), t).text).toBe('conversation.media.image')
    expect(lastLine(file('image/webp', 'globals.terms.image'), t).text).toBe('conversation.media.sticker')
    expect(lastLine(file('video/mp4', 'globals.terms.video'), t).text).toBe('conversation.media.video')
    expect(lastLine(file('audio/ogg; codecs=opus', 'globals.terms.audio'), t).text).toBe('conversation.media.audio')
    expect(lastLine(file('application/pdf', 'globals.terms.file', 'laudo.pdf'), t).text).toBe('laudo.pdf')
    expect(lastLine(file('application/pdf', 'globals.terms.file'), t).text).toBe('conversation.media.document')
    expect(lastLine(file('application/pdf', '', 'laudo.pdf'), t).text).toBe('laudo.pdf')
  })

  it('keeps the caption after the icon of the file', () => {
    const { signs, text } = lastLine(file('image/jpeg', 'Segue a foto'), t)
    expect(text).toBe('Segue a foto')
    expect(signs).toHaveLength(1)
    expect(signs[0].label).toBeUndefined()
    // With a caption, a WebP is a picture and not a sticker.
    expect(looks(file('image/webp', 'Segue a foto'))).toEqual(looks(file('image/jpeg', 'Segue a foto')))
  })

  it('leaves the green microphone to voice messages', () => {
    expect(looks(file('audio/ogg', 'globals.terms.audio'))[0]).toContain('text-brand')
    expect(looks(file('audio/mpeg', 'globals.terms.audio'))[0]).not.toContain('text-brand')
  })

  it('draws the ticks before the file', () => {
    const sent = row({ type: 'outgoing', status: 'sent', content_type: 'image/png', files: 1 }, 'globals.terms.image')
    expect(labels(sent)).toEqual(['globals.terms.sent', undefined])
  })

  it('shows a paper clip beside the text of an e-mail', () => {
    const mail = { ...file('application/pdf', 'Segue o contrato', 'contrato.pdf'), inbox_channel: 'email' }
    expect(lastLine(mail, t).text).toBe('Segue o contrato')
    expect(looks(mail)).not.toEqual(looks(file('application/pdf', 'Segue o contrato', 'contrato.pdf')))
  })
})

describe('a message the search found', () => {
  const found = (extra) => ({ type: 'outgoing', status: 'sent', provider_status: 'read', inbox_channel: 'whatsapp', ...extra })

  it('has its ticks and no formatting marks', () => {
    const { signs, text } = foundLine(found({ snippet: '*Ana*:\nsegue o _laudo_ & a guia' }), t)
    expect(signs.map((sign) => sign.label)).toEqual(['globals.terms.read'])
    expect(text).toBe('Ana: segue o laudo & a guia')
  })

  it('keeps the text of another channel as it is', () => {
    const message = found({ type: 'incoming', status: 'received', inbox_channel: 'email', text_content: 'Total: 2 * 3 * 4' })
    expect(foundLine(message, t)).toEqual({ signs: [], text: 'Total: 2 * 3 * 4' })
  })
})
