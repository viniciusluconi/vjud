import type { Draft } from '@/api/types/atendimento'
import { conversationRow } from '../../../../testes/conversas'
import { draftTexts, matchesSearch, oneLine } from './preview'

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
  expect(oneLine('Bom dia,\n\nSegue o  comprovante.\r\n')).toBe('Bom dia, Segue o comprovante.')
  expect(oneLine(null)).toBe('')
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

test('the search looks at the name, e-mail, subject, message and reference, whatever the accents', () => {
  const row = conversationRow('a', {
    contact: { ...conversationRow('a').contact, first_name: 'João', email: 'joao@exemplo.invalid' },
    subject: 'Revisão do contrato',
    last_message: 'Segue a petição',
    reference_number: '107'
  })
  for (const term of ['joao a', 'JOAO@', 'revisao', 'petição', '107', ' peticao '])
    expect(matchesSearch(row, term)).toBe(true)
  expect(matchesSearch(row, 'maria')).toBe(false)
})
