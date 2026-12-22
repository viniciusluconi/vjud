import type { Inbox, WhatsAppTemplate } from '@/api/types/atendimento'
import { addressesOf, emailBody, emailProblems, isTemplateReady, whatsAppBody } from './create'
import { blankEmail, blankWhatsApp, type Contact } from './draft'

const inbox = {
  id: 3,
  name: 'E-mail do escritório',
  channel: 'email',
  enabled: true,
  from: 'Escritório Exemplo <Contato@exemplo.invalid>',
  aliases: [
    { email: 'Civel@exemplo.invalid', verification_status: 'verified' },
    { email: 'novo@exemplo.invalid', verification_status: 'pending' }
  ]
} as Inbox

const contact: Contact = {
  id: 6,
  first_name: 'Marcos',
  last_name: 'Antunes',
  email: 'marcos@exemplo.invalid',
  phone_number: '11900000101',
  phone_number_country_code: 'BR',
  external_user_id: 'cliente-12'
}

const written = {
  ...blankEmail(),
  to: ' marcos@exemplo.invalid ',
  firstName: 'Marcos',
  lastName: 'Antunes',
  subject: 'Prazo ',
  text: 'Bom dia\nTudo bem?'
}

test('an inbox writes from its own address and from the confirmed ones', () => {
  expect(addressesOf(inbox)).toEqual(['contato@exemplo.invalid', 'civel@exemplo.invalid'])
})

test('says what is missing in an e-mail, field by field', () => {
  expect(Object.keys(emailProblems(blankEmail(), undefined)).sort()).toEqual(
    ['firstName', 'inbox', 'subject', 'text', 'to'].sort()
  )
  expect(emailProblems(written, inbox)).toEqual({})
  expect(emailProblems({ ...written, cc: 'a@b.invalid, c' }, inbox)).toEqual({
    cc: 'Endereço de e-mail inválido'
  })
})

test('sends the e-mail as the web does, without changing the contact', () => {
  const body = emailBody(
    {
      ...written,
      contact,
      from: 'civel@exemplo.invalid',
      cc: 'a@b.invalid, c@d.invalid,',
      agent: 2,
      files: [
        { key: 'a', name: 'a.pdf', size: 1, id: 41 },
        { key: 'b', name: 'b.pdf', size: 1, failed: true }
      ]
    },
    inbox
  )
  expect(body).toEqual({
    inbox_id: 3,
    send_from: 'civel@exemplo.invalid',
    contact_email: 'marcos@exemplo.invalid',
    cc: ['a@b.invalid', 'c@d.invalid'],
    bcc: [],
    first_name: 'Marcos',
    last_name: 'Antunes',
    external_user_id: 'cliente-12',
    reuse_contact: true,
    team_id: null,
    agent_id: 2,
    subject: 'Prazo',
    content: '<p>Bom dia<br>Tudo bem?</p>',
    attachments: [41],
    initiator: 'agent'
  })
})

test('a macro that nobody touched goes with its own formatting', () => {
  const source = { html: '<p>Olá, <u>tudo bem</u>?</p>', text: 'Olá, tudo bem?' }
  expect(emailBody({ ...written, text: source.text, source }, inbox).content).toBe(source.html)
  expect(emailBody({ ...written, text: 'Olá!', source }, inbox).content).toBe('<p>Olá!</p>')
})

const template = {
  id: 11,
  body_content: 'Olá, {{1}}! Audiência no dia {{2}}.',
  header_type: 'TEXT',
  header_content: 'Audiência de {{nome}}',
  buttons: [
    { type: 'QUICK_REPLY', text: 'Confirmo' },
    { type: 'URL', text: 'Ver o local', url: 'https://exemplo.invalid/{{1}}' }
  ]
} as WhatsAppTemplate

const values = {
  'body:1': 'Marcos',
  'body:2': '10/01',
  'header:nome': 'Marcos',
  button_url_1: 'forum'
}

test('a template only goes with every blank filled in', () => {
  expect(isTemplateReady(template, values)).toBe(true)
  expect(isTemplateReady(template, { ...values, 'body:2': ' ' })).toBe(false)
})

test('writes to a contact by their number on the server, and to someone new by what was typed', () => {
  const draft = { ...blankWhatsApp(), agent: 2, number: '11900000101', firstName: 'Marcos', values }
  expect(whatsAppBody({ ...draft, contact }, inbox, template)).toEqual({
    inbox_id: 3,
    team_id: null,
    agent_id: 2,
    whatsapp_template_id: 11,
    whatsapp_template_params: values,
    contact_id: 6
  })
  expect(whatsAppBody(draft, inbox, template)).toMatchObject({
    first_name: 'Marcos',
    last_name: '',
    phone_number: '11900000101',
    phone_number_country_code: 'BR'
  })
})
