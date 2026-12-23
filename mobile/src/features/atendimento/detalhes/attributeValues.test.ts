import { queryClient } from '@/api/queries'
import type { CustomAttribute } from '@/api/types/atendimento'
import { contactRecord, conversationOf } from '../../../../testes/contatos'
import { Dropped, Refusal, serve } from '../../../../testes/server'
import { conversationQuery } from '../queries'
import { linkOf, readTyped, saveAttribute, showValue } from './attributeValues'

const UUID = 'c1'
const PATH = `/api/v1/conversations/${UUID}`

const field = (
  data_type: CustomAttribute['data_type'],
  change: Partial<CustomAttribute> = {}
): CustomAttribute => ({
  id: 1,
  name: 'Campo',
  description: '',
  applies_to: 'conversation',
  key: 'campo',
  data_type,
  values: [],
  regex: '',
  regex_hint: '',
  created_at: '',
  updated_at: '',
  ...change
})

test('a value is read as a person writes it', () => {
  expect(showValue(field('date'), '2024-03-11')).toBe('11/03/2024')
  expect(showValue(field('number'), 1250.5)).toBe('1250,5')
  expect(showValue(field('number'), 0)).toBe('0')
  expect(showValue(field('text'), null)).toBe('')
})

test('only an address of the web opens as a link', () => {
  expect(linkOf(field('link'), 'https://pasta.example.com')).toBe('https://pasta.example.com')
  expect(linkOf(field('link'), 'javascript:alert(1)')).toBeNull()
  expect(linkOf(field('link'), 'pasta')).toBeNull()
  expect(linkOf(field('text'), 'https://pasta.example.com')).toBeNull()
})

test('a number is read as it is written in Brazil', () => {
  expect(readTyped(field('number'), ' 1250,50 ')).toEqual({ value: 1250.5 })
  expect(readTyped(field('number'), '1.250')).toEqual({ value: 1250 })
  expect(readTyped(field('number'), '-1.250.000,5')).toEqual({ value: -1250000.5 })
  expect(readTyped(field('number'), '1.25')).toEqual({ value: 1.25 })
})

test('what is typed becomes the value of its kind, or tells what is wrong', () => {
  expect(readTyped(field('number'), '-3')).toEqual({ value: -3 })
  expect(readTyped(field('number'), 'mil')).toEqual({ error: 'Valor inválido' })
  expect(readTyped(field('link'), 'pasta do cliente')).toEqual({ error: 'URL inválida' })
  expect(readTyped(field('text'), '  ')).toEqual({ error: 'Obrigatório' })
})

test("a text follows the office's own rule, and a broken rule stops nobody", () => {
  const cpf = field('text', { regex: '^\\d{11}$', regex_hint: 'Só os 11 números' })
  expect(readTyped(cpf, '123')).toEqual({ error: 'Só os 11 números' })
  expect(readTyped(cpf, '00000000000')).toEqual({ value: '00000000000' })
  expect(readTyped(field('text', { regex: '(' }), '123')).toEqual({ value: '123' })
})

describe('saving', () => {
  const ofContact = field('text', { applies_to: 'contact' })
  const ofConversation = field('text')
  const detail = conversationQuery(UUID).queryKey
  const known = conversationOf(UUID, {
    custom_attributes: { campo: 'antes', outro: 1 },
    contact: contactRecord({ custom_attributes: { campo: 'antes', outro: 1 } })
  })
  const now = () => queryClient.getQueryData(detail)

  const open = (routes: Record<string, unknown>) => {
    const asked = serve(routes)
    queryClient.setQueryData(detail, known)
    return asked
  }

  test("a contact's field goes alone, and is taken off with nothing in its place", async () => {
    const asked = open({ [`PUT ${PATH}/contacts/custom-attributes`]: true })
    await saveAttribute(UUID, ofContact, 'depois')
    await saveAttribute(UUID, ofContact, null)
    // The server joins what comes to what it has: a field left out would come back.
    expect(asked.map(({ body }) => body)).toEqual([{ campo: 'depois' }, { campo: null }])
    expect(now()?.contact.custom_attributes).toEqual({ campo: null, outro: 1 })
  })

  test("a conversation's field goes with the others as they are in the server now", async () => {
    const asked = open({
      [`GET ${PATH}`]: { ...known, custom_attributes: { campo: 'antes', outro: 2, novo: 'x' } },
      [`PUT ${PATH}/custom-attributes`]: true
    })
    await saveAttribute(UUID, ofConversation, 'depois')
    expect(asked.at(-1)).toMatchObject({
      what: `PUT ${PATH}/custom-attributes`,
      body: { campo: 'depois', outro: 2, novo: 'x' }
    })
    expect(now()?.custom_attributes).toEqual({ campo: 'depois', outro: 1 })
  })

  test('what the server refuses goes back to what it was', async () => {
    open({
      [`PUT ${PATH}/contacts/custom-attributes`]: () => {
        throw new Refusal(403, 'Permissão negada')
      }
    })
    const saving = saveAttribute(UUID, ofContact, 'depois')
    expect(now()?.contact.custom_attributes).toMatchObject({ campo: 'depois' })
    await expect(saving).rejects.toThrow('Permissão negada')
    expect(now()?.contact.custom_attributes).toEqual({ campo: 'antes', outro: 1 })
  })

  test('without an answer nobody knows: the new value stays until the server is read again', async () => {
    open({
      [`PUT ${PATH}/contacts/custom-attributes`]: () => {
        throw new Dropped()
      }
    })
    await expect(saveAttribute(UUID, ofContact, 'depois')).rejects.toMatchObject({
      uncertain: true
    })
    expect(now()?.contact.custom_attributes).toMatchObject({ campo: 'depois' })
  })
})
