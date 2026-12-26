// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mentionsIn, messageParts } from './outgoingMessage'

const whatsapp = { inbox_channel: 'whatsapp' }
const email = { inbox_channel: 'email' }
const record = (contentType) => ({ record: { content_type: contentType } })
const photo = record('image/png')
const pdf = record('application/pdf')
const audio = { file: { type: 'audio/ogg' }, uploaded: Promise.resolve(null) }
const reply = { conversation: whatsapp, type: 'reply', html: '<p>oi</p>', text: 'oi' }

describe('messageParts', () => {
  it('sends each file of a WhatsApp reply on its own, the text on the first', () => {
    expect(messageParts({ ...reply, files: [photo, pdf] })).toEqual([
      { html: '<p>oi</p>', text: 'oi', files: [photo] },
      { html: '', text: '', files: [pdf] }
    ])
  })

  it('sends the text ahead of an audio file, which takes none', () => {
    expect(messageParts({ ...reply, files: [audio, photo] })).toEqual([
      { html: '<p>oi</p>', text: 'oi', files: [] },
      { html: '', text: '', files: [audio] },
      { html: '', text: '', files: [photo] }
    ])
  })

  it('keeps an email or a private note whole', () => {
    const files = [photo, audio]
    expect(messageParts({ ...reply, conversation: email, files })).toEqual([{ html: '<p>oi</p>', text: 'oi', files }])
    expect(messageParts({ ...reply, type: 'private_note', files })).toHaveLength(1)
  })

  it('takes a picture inside the text as content, and an empty paragraph as none', () => {
    const image = '<p><img src="/uploads/1" class="inline-image"></p>'
    expect(messageParts({ conversation: email, type: 'reply', html: image })).toHaveLength(1)
    expect(messageParts({ ...reply, html: '<p></p>', text: ' \n' })).toEqual([])
    expect(messageParts({ ...reply, html: '<p></p>', text: '', files: [photo] })).toEqual([{ html: '', text: '', files: [photo] }])
  })
})

describe('mentionsIn', () => {
  it('lists each agent and team once', () => {
    const html =
      '<p><span data-type="agent" data-id="4">@Bia</span> <span data-type="team" data-id="4">@Fiscal</span> ' +
      '<span data-type="agent" data-id="4">@Bia</span> <span data-type="other" data-id="9">x</span></p>'
    expect(mentionsIn(html)).toEqual([{ id: 4, type: 'agent' }, { id: 4, type: 'team' }])
    expect(mentionsIn('')).toEqual([])
  })
})
