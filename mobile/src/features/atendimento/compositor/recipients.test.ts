import type { Conversation, Message } from '@/api/types/atendimento'
import { invalidRecipients, recipientsOf, sendersOf, split } from './recipients'

const conversation = {
  inbox_mail: 'Escritório <contato@escritorio.invalid>',
  inbox_reply_to: 'respostas@escritorio.invalid',
  inbox_aliases: [
    { email: 'Civel@escritorio.invalid', verification_status: 'verified' },
    { email: 'novo@escritorio.invalid', verification_status: 'pending' }
  ],
  contact: { email: 'beatriz@cliente.invalid' }
} as unknown as Conversation

const message = (type: 'incoming' | 'outgoing', meta: Message['meta'], other = {}) =>
  ({ type, private: false, meta, ...other }) as Message

test('an answer goes to who wrote, with a copy to who else got the message, and never to ourselves', () => {
  const recipients = recipientsOf(conversation, [
    message('incoming', {
      from: ['Beatriz <beatriz@cliente.invalid>'],
      to: [
        'contato+conv-13216cf7-6626-4b0d-a938-46ce65a20701@escritorio.invalid',
        'socio@cliente.invalid'
      ],
      cc: ['financeiro@cliente.invalid', 'CIVEL@escritorio.invalid', 'socio@cliente.invalid'],
      inbox_address: 'civel@escritorio.invalid'
    })
  ])
  expect(recipients).toEqual({
    from: 'civel@escritorio.invalid',
    to: 'beatriz@cliente.invalid',
    cc: 'financeiro@cliente.invalid, socio@cliente.invalid',
    bcc: ''
  })
})

test('when somebody else writes, the contact gets a copy', () => {
  const { to, cc } = recipientsOf(conversation, [
    message('incoming', { from: ['socio@cliente.invalid'], to: ['contato@escritorio.invalid'] })
  ])
  expect(to).toBe('socio@cliente.invalid')
  expect(cc).toBe('beatriz@cliente.invalid')
})

test('after our own message, the recipients are the same, and notes and automatic messages do not count', () => {
  const recipients = recipientsOf(conversation, [
    message('outgoing', {}, { private: true }),
    message('outgoing', { is_automated: true, to: ['outro@cliente.invalid'] }),
    message('outgoing', {
      to: ['socio@cliente.invalid'],
      cc: ['beatriz@cliente.invalid'],
      send_from: 'contato@escritorio.invalid'
    })
  ])
  expect(recipients).toMatchObject({ to: 'socio@cliente.invalid', cc: 'beatriz@cliente.invalid' })
})

test('without messages it goes to the contact, from the address of the inbox', () => {
  expect(recipientsOf(conversation, [])).toEqual({
    from: 'contato@escritorio.invalid',
    to: 'beatriz@cliente.invalid',
    cc: '',
    bcc: ''
  })
})

test('only addresses already confirmed can be the sender', () => {
  expect(sendersOf(conversation)).toEqual([
    'contato@escritorio.invalid',
    'civel@escritorio.invalid'
  ])
})

test('each field says which of its addresses are wrong', () => {
  const recipients = { from: '', to: 'ana@cliente, bia@cliente.invalid', cc: 'x, y', bcc: '' }
  expect(invalidRecipients(recipients)).toEqual({
    to: 'E-mail inválido: ana@cliente',
    cc: 'E-mails inválidos: x, y'
  })
  expect(split(' a@b.c ,, d@e.f ')).toEqual(['a@b.c', 'd@e.f'])
})
