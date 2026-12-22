import { queryClient } from '@/api/queries'
import type { ContactFull } from '@/api/types/atendimento'
import { conversationQuery } from '@/features/atendimento/queries'
import { CONTACT_ID, contactRecord, conversationOf, fieldsOf } from '../../../testes/contatos'
import { Refusal, serve, type Asked } from '../../../testes/server'
import {
  changePhoto,
  checkRecord,
  createContact,
  recordOf,
  saveContact,
  setBlocked,
  type ContactRecord
} from './contact'
import { contactQuery, contactsQuery } from './queries'

jest.mock('@/lib/files', () => ({ readBytes: async () => new Uint8Array([1, 2, 3]) }))
jest.mock('@/features/arquivos/files', () => ({ shareFile: jest.fn() }))

const PATH = `/api/v1/contacts/${CONTACT_ID}`
const PHOTO = { uri: 'file:///foto.jpg', name: 'foto.jpeg', type: 'image/jpeg' }

const stored = contactRecord()
const whole = {
  first_name: 'Marcos',
  last_name: 'Antunes',
  email: 'marcos@example.com',
  phone_number: '11900000101',
  phone_number_country_code: 'BR',
  country: 'BR'
}

/** The server keeps one contact, and answers a change as it does: without the numbers in other channels. */
function serveContact(contact = stored) {
  const answer = ({ channel_identities: _, ...rest }: ContactFull) => rest
  return serve({
    [`GET ${PATH}`]: contact,
    [`PUT ${PATH}`]: ({ form }: Asked) => {
      const { avatar_url: photo, files, ...fields } = fieldsOf(form)
      return answer({
        ...contact,
        ...(fields as Partial<ContactFull>),
        avatar_url: files ? '/uploads/foto-nova' : photo || null
      })
    },
    [`PUT ${PATH}/block`]: ({ body }: Asked) =>
      answer({ ...contact, enabled: Boolean(body?.enabled) })
  })
}

const sent = (asked: Asked[]) => fieldsOf(asked.at(-1)?.form)

test('saving sends the whole record with its photo, because what is left out is erased', async () => {
  const asked = serveContact()
  await saveContact(stored, { ...recordOf(stored), last_name: ' Antunes Neto ' })
  expect(asked.map(({ what }) => what)).toEqual([`PUT ${PATH}`])
  expect(sent(asked)).toEqual({
    ...whole,
    last_name: 'Antunes Neto',
    avatar_url: '/uploads/foto-de-agora'
  })
})

test('what the contact does not have goes empty, and never as a word', async () => {
  const bare = contactRecord({
    last_name: '',
    email: null,
    country: null,
    avatar_url: null
  })
  const asked = serveContact(bare)
  await saveContact(bare, recordOf(bare))
  expect(sent(asked)).toEqual({ ...whole, last_name: '', email: '', country: '', avatar_url: '' })
})

test('the country only goes with a number', async () => {
  const asked = serveContact()
  await saveContact(stored, { ...recordOf(stored), phone_number: '' })
  expect(sent(asked)).toMatchObject({ phone_number: '', phone_number_country_code: '' })
})

test('a new photo goes with the current one, so a refused file does not leave the contact without any', async () => {
  const asked = serveContact()
  await changePhoto(CONTACT_ID, PHOTO)
  expect(sent(asked)).toEqual({
    ...whole,
    avatar_url: '/uploads/foto-de-agora',
    files: 'foto.jpeg'
  })
})

test('changing the photo writes the rest as it is in the server now, and not as it was on the screen', async () => {
  const asked = serveContact(contactRecord({ phone_number: '11900000999' }))
  queryClient.setQueryData(contactQuery(CONTACT_ID).queryKey, stored)
  await changePhoto(CONTACT_ID, PHOTO)
  expect(asked.map(({ what }) => what)).toEqual([`GET ${PATH}`, `PUT ${PATH}`])
  expect(sent(asked)).toMatchObject({ phone_number: '11900000999' })
})

test('taking the photo off leaves everything else', async () => {
  const asked = serveContact()
  await changePhoto(CONTACT_ID, null)
  expect(sent(asked)).toEqual({ ...whole, avatar_url: '' })
})

test('a change shows on their page, in the list and in the open conversation', async () => {
  serveContact()
  const page = contactQuery(CONTACT_ID).queryKey
  const list = contactsQuery('', { field: 'users.created_at', direction: 'desc' }).queryKey
  const conversation = conversationQuery('c1').queryKey
  const other = conversationQuery('c2').queryKey
  queryClient.setQueryData(page, stored)
  queryClient.setQueryData(list, {
    pages: [{ results: [stored], total: 1, per_page: 30, total_pages: 1, page: 1 }],
    pageParams: [1]
  })
  queryClient.setQueryData(conversation, conversationOf('c1'))
  queryClient.setQueryData(other, conversationOf('c2', { contact_id: 99 }))

  await saveContact(stored, { ...recordOf(stored), first_name: 'Marco' })
  expect(queryClient.getQueryData(page)?.first_name).toBe('Marco')
  expect(queryClient.getQueryData(list)?.pages[0]?.results[0]?.first_name).toBe('Marco')
  expect(queryClient.getQueryData(conversation)?.contact.first_name).toBe('Marco')
  expect(queryClient.getQueryData(other)?.contact.first_name).toBe('Marcos')

  // The answer comes without them, and they are still the contact's.
  await setBlocked(CONTACT_ID, true)
  expect(queryClient.getQueryData(page)).toMatchObject({
    enabled: false,
    channel_identities: stored.channel_identities
  })
})

test('creating rejects with what the server says', async () => {
  serve({
    'POST /api/v1/contacts': () => {
      throw new Refusal(400, 'Já existe outro contato com o mesmo e-mail')
    }
  })
  await expect(createContact(recordOf(stored))).rejects.toThrow('mesmo e-mail')
})

describe('what the form accepts', () => {
  const check = (change: Partial<ContactRecord>, contact?: ContactFull) =>
    checkRecord({ ...recordOf(stored), ...change }, contact)

  test('a complete contact, or one with only a way to be reached', () => {
    expect(check({})).toEqual({})
    expect(check({ email: '' })).toEqual({})
    expect(check({ phone_number: '', last_name: '' })).toEqual({})
  })

  test('a first name of two to fifty letters', () => {
    expect(check({ first_name: ' ' })).toEqual({ first_name: 'Obrigatório' })
    const size = { first_name: 'Deve ter entre 2 e 50 caracteres' }
    expect(check({ first_name: 'M ' })).toEqual(size)
    expect(check({ first_name: 'M'.repeat(51) })).toEqual(size)
  })

  test('an e-mail or a phone number', () => {
    expect(check({ email: '', phone_number: '' }).email).toMatch(/^Adicione um e-mail ou/)
    expect(check({ email: 'marcos@' })).toEqual({ email: 'Endereço de e-mail inválido' })
  })

  test('not to erase the e-mail, which the server would keep saying that it saved', () => {
    expect(check({ email: '' }, stored)).toEqual({
      email: 'O e-mail de um contato pode ser trocado, mas não apagado.'
    })
    expect(check({ email: '' }, contactRecord({ email: null }))).toEqual({})
  })

  test('numbers as people write them, up to twenty characters', () => {
    for (const phone of ['+55 (11) 90000-0101', '11900000101', '3000-0101'])
      expect(check({ phone_number: phone })).toEqual({})
    const invalid = { phone_number: 'Número de telefone inválido' }
    expect(check({ phone_number: 'ramal 12' })).toEqual(invalid)
    expect(check({ phone_number: '()' })).toEqual(invalid)
    expect(check({ phone_number: '1'.repeat(21) })).toEqual({
      phone_number: 'Deve ter no máximo 20 caracteres'
    })
  })
})
