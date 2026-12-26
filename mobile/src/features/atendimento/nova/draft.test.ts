import {
  chooseEmailContact,
  chooseWhatsAppContact,
  discardDraft,
  editEmail,
  editWhatsApp,
  typeAddress,
  typeNumber,
  useNewConversation,
  type Contact
} from './draft'

const person = (id: number, change: Partial<Contact> = {}): Contact => ({
  id,
  first_name: 'Marcos',
  last_name: 'Antunes',
  email: `pessoa${id}@exemplo.invalid`,
  phone_number: `1190000010${id}`,
  phone_number_country_code: 'BR',
  external_user_id: null,
  ...change
})

beforeEach(() => discardDraft())

describe('what was sent by e-mail without an answer', () => {
  const doubt = {
    at: 1,
    inbox: 'E-mail',
    to: 'pessoa1@exemplo.invalid',
    subject: 'Prazo',
    known: []
  }
  const inDoubt = () => useNewConversation.getState().email.doubt !== null
  beforeEach(() => {
    chooseEmailContact(person(1))
    editEmail({ inbox: 3, subject: 'Prazo', doubt })
  })

  test('stays in doubt while the same person is written to', () => {
    editEmail({ text: 'Bom dia', cc: 'copia@exemplo.invalid' })
    chooseEmailContact(person(1))
    typeAddress('pessoa1@exemplo.invalid')
    expect(inDoubt()).toBe(true)
  })

  test('says nothing about somebody else, nor about another inbox', () => {
    chooseEmailContact(person(2))
    expect(inDoubt()).toBe(false)
    editEmail({ doubt })
    typeAddress('outra@exemplo.invalid')
    expect(inDoubt()).toBe(false)
    editEmail({ doubt })
    editEmail({ inbox: 4 })
    expect(inDoubt()).toBe(false)
  })
})

describe('what was sent by WhatsApp without an answer', () => {
  const doubt = { inbox: 1, contact: 1, number: '11900000101' }
  const inDoubt = () => useNewConversation.getState().whatsapp.doubt !== null
  beforeEach(() => {
    chooseWhatsAppContact(person(1))
    editWhatsApp({ inbox: 1, doubt })
  })

  test('stays in doubt while the same person is written to', () => {
    editWhatsApp({ template: 11 })
    chooseWhatsAppContact(person(1))
    expect(inDoubt()).toBe(true)
  })

  test('says nothing about somebody else, nor about another inbox', () => {
    chooseWhatsAppContact(person(2))
    expect(inDoubt()).toBe(false)
    editWhatsApp({ doubt })
    typeNumber({ number: '11900000109' })
    expect(inDoubt()).toBe(false)
    editWhatsApp({ doubt })
    typeNumber({ country: 'PT' })
    expect(inDoubt()).toBe(false)
    editWhatsApp({ doubt })
    editWhatsApp({ inbox: 2 })
    expect(inDoubt()).toBe(false)
  })
})
