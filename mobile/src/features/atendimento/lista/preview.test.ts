import type {
  ConversationListItem,
  Draft,
  LastMessage,
  MessageResult
} from '@/api/types/atendimento'
import { conversationRow, lastMessage } from '../../../../testes/conversas'
import { draftTexts, foundLine, lastLine, rowText } from './preview'

const draft = (type: Draft['type'], content: string, meta: Draft['meta'] = {}): Draft => ({
  id: 1,
  conversation_id: 1,
  conversation_uuid: 'a',
  user_id: 7,
  type,
  content,
  meta,
  created_at: '2026-12-22T12:00:00Z',
  updated_at: '2026-12-22T12:00:00Z'
})
const file = (content_type: string) => ({
  attachments: [{ id: 1, uuid: 'u', url: '', size: 1, filename: 'arquivo', content_type }]
})

test('a message with line breaks fits in one line', () => {
  expect(rowText('Bom dia,\n\nSegue o  comprovante.\r\n')).toBe('Bom dia, Segue o comprovante.')
  expect(rowText(null)).toBe('')
})

describe('the last message', () => {
  /** What is drawn, with its colour when it has one, then what is said aloud and written. */
  const drawn = (
    change: Partial<LastMessage> | undefined,
    row: Partial<ConversationListItem> = {},
    supported = true
  ) => {
    const { signs, from, text } = lastLine(
      conversationRow('a', { last_message: 'Segue', last_message_sender: 'agent', ...row }),
      change && lastMessage('a', change),
      supported
    )
    return [
      signs.map(({ icon, color }) =>
        [icon.replace(/(-outline)?-rounded$/, ''), color].join(' ').trim()
      ),
      from,
      text
    ]
  }
  const said = (change: Partial<LastMessage>, row: Partial<ConversationListItem> = {}) =>
    lastLine(conversationRow('a', row), lastMessage('a', change), true).signs.flatMap(
      ({ label }) => label ?? []
    )

  test('of the office says how far it got, by the rule of the conversation', () => {
    expect(drawn({})).toEqual([['tick-sent'], 'Agente', 'Segue'])
    expect(drawn({ provider_status: 'delivered' })).toEqual([['tick-twice'], 'Agente', 'Segue'])
    expect(drawn({ provider_status: 'read' })).toEqual([
      ['tick-twice chatTickRead'],
      'Agente',
      'Segue'
    ])
    // Only WhatsApp says so.
    expect(drawn({ provider_status: 'read' }, { inbox_channel: 'email' })[0]).toEqual(['tick-sent'])
    // On the office's site, by when the contact was last there.
    const onSite = (seen: string) =>
      drawn({ contact_last_seen_at: seen }, { inbox_channel: 'livechat' })[0]
    expect(onSite('2026-12-22T11:59:00Z')).toEqual(['tick-sent'])
    expect(onSite('2026-12-22T12:01:00Z')).toEqual(['tick-twice chatTickRead'])
    expect(said({ provider_status: 'read' })).toEqual(['Lida'])
  })

  test('says when it did not go, or has not gone yet', () => {
    expect(drawn({ status: 'failed', provider_status: 'read' })[0]).toEqual(['error destructive'])
    expect(drawn({ status: 'pending' })[0]).toEqual(['tick-wait'])
    expect(said({ status: 'failed' })).toEqual(['Mensagem não enviada'])
  })

  test('of the contact, or something that happened, has no mark', () => {
    expect(drawn({ type: 'incoming' })).toEqual([[], undefined, 'Segue'])
    expect(drawn({ type: 'activity' })).toEqual([[], undefined, 'Segue'])
  })

  test('that is a note has a lock, and never a tick', () => {
    expect(drawn({ private: true, provider_status: 'read' })).toEqual([
      ['lock'],
      'Nota privada',
      'Segue'
    ])
  })

  test('with a file says of which kind', () => {
    const file = (content_type: string, last_message: string, change: Partial<LastMessage> = {}) =>
      drawn({ type: 'incoming', content_type, ...change }, { last_message })
    expect(file('image/jpeg', 'Imagem')).toEqual([['image'], undefined, 'Imagem'])
    expect(file('image/jpeg', 'O documento')).toEqual([['image'], undefined, 'O documento'])
    expect(file('image/webp', 'Imagem')).toEqual([['sticker'], undefined, 'Figurinha'])
    expect(file('video/mp4', 'Vídeo')[0]).toEqual(['smart-display'])
    expect(file('audio/ogg; codecs=opus', 'Áudio')[0]).toEqual(['mic'])
    expect(file('audio/mpeg', 'Áudio')[0]).toEqual(['headphones'])
    expect(file('application/pdf', 'Arquivo', { file_name: 'contrato.pdf' })).toEqual([
      ['description'],
      undefined,
      'contrato.pdf'
    ])
    // After the ticks, in an answer.
    expect(drawn({ content_type: 'image/png' }, { last_message: 'Imagem' })[0]).toEqual([
      'tick-sent',
      'image'
    ])
  })

  test('without what only the server knows, an answer has an arrow and a note has nothing', () => {
    const at = '2026-12-22T12:00:00Z'
    const answer = { last_message_at: at, last_interaction_at: at }
    const note = { last_message_at: at, last_interaction_at: '2026-12-22T11:00:00Z' }
    expect(drawn(undefined, answer, false)).toEqual([['reply'], 'Agente', 'Segue'])
    expect(drawn(undefined, note, false)).toEqual([[], undefined, 'Segue'])
    // It is on its way: an arrow would be there for a moment.
    expect(drawn(undefined, answer)).toEqual([[], 'Agente', 'Segue'])
  })
})

describe('a message that was found', () => {
  const found = (change: Partial<MessageResult> = {}) => {
    const { signs, text } = foundLine({
      type: 'outgoing',
      private: false,
      status: 'sent',
      provider_status: '',
      created_at: '2026-12-22T12:00:00Z',
      contact_last_seen_at: null,
      snippet: '*Ana*:\nsegue o _laudo_ & a guia',
      text_content: '',
      inbox_channel: 'whatsapp',
      ...change
    } as MessageResult)
    return [signs.map(({ label }) => label), text]
  }

  test('says how far it got, by the rule of the list', () => {
    expect(found()).toEqual([['Enviada'], 'Ana: segue o laudo & a guia'])
    expect(found({ provider_status: 'read' })[0]).toEqual(['Lida'])
    expect(found({ status: 'failed' })[0]).toEqual(['Mensagem não enviada'])
    expect(found({ private: true })[0]).toEqual(['Nota privada'])
    expect(found({ type: 'incoming', status: 'received' })[0]).toEqual([])
    const seen = '2026-12-22T12:01:00Z'
    expect(found({ inbox_channel: 'livechat', contact_last_seen_at: seen })[0]).toEqual(['Lida'])
  })

  test('of an older server, has only its text', () => {
    expect(found({ status: undefined, provider_status: undefined })[0]).toEqual([])
  })

  test('only loses the marks when it came from WhatsApp', () => {
    expect(found({ inbox_channel: 'email', snippet: null, text_content: '2 *3*\n4' })[1]).toBe(
      '2 *3* 4'
    )
  })
})

describe('what was being written', () => {
  test('is shown without the format', () => {
    const html = '<p>Bom dia, <b>Márcia</b>!</p><p>Silva &amp; Filhos<br>responderam</p>'
    expect(draftTexts([draft('reply', html)], {}).get('a')).toBe(
      'Bom dia, Márcia! Silva & Filhos responderam'
    )
  })

  test('of an answer and a note, shows the one used last, or the answer', () => {
    const both = [draft('private_note', '<p>nota</p>'), draft('reply', '<p>resposta</p>')]
    expect(draftTexts(both, {}).get('a')).toBe('resposta')
    expect(draftTexts([...both].reverse(), {}).get('a')).toBe('resposta')
    expect(draftTexts([...both].reverse(), { a: 'private_note' }).get('a')).toBe('nota')
  })

  test('without text, says what file is there', () => {
    expect(draftTexts([draft('reply', '', file('audio/ogg; codecs=opus'))], {}).get('a')).toBe(
      'Áudio'
    )
    expect(draftTexts([draft('reply', '<p></p>', file('application/pdf'))], {}).get('a')).toBe(
      'Arquivo'
    )
    expect(draftTexts([draft('reply', '<p><img src="x"></p>')], {}).get('a')).toBe('Imagem')
  })
})
