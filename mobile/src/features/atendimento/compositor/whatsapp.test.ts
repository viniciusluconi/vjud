import type { WhatsAppTemplate } from '@/api/types/atendimento'
import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type { StagedMedia } from './content'
import {
  isTemplateReady,
  linkedBlock,
  templateFields,
  templatePreview,
  templateRequest,
  templatesQuery,
  windowLeft,
  windowNotice
} from './whatsapp'

// What the cache keeps for later would hold the test open.
afterEach(() => queryClient.clear())

const NOW = Date.parse('2026-12-22T18:00:00Z')
const HOUR = 60 * 60_000

test('the office may write for 24 hours after the last message of the contact', () => {
  const left = (last: string | null) => windowLeft({ contact_last_inbound_at: last }, NOW)
  expect(left('2026-12-22T17:00:00Z')).toBe(23 * HOUR)
  expect(left('2026-12-21T18:00:00Z')).toBe(0)
  expect(left(null)).toBe(0)
})

test('the time left is only said in the last four hours', () => {
  expect(windowNotice(5 * HOUR)).toBeNull()
  expect(windowNotice(3 * HOUR + 12 * 60_000)).toBe('3h 12m')
  expect(windowNotice(12 * 60_000)).toBe('12m')
  expect(windowNotice(0)).toBeNull()
})

test('the linked phone that does not send says why, until when and what to do meanwhile', () => {
  const status = { ready: false, allowed: false, auto_resume: false }
  expect(linkedBlock({ ...status, code: 'spam_flagged', until: '2026-12-24T15:30:00' })).toEqual([
    'O WhatsApp limitou o número por spam: muitas mensagens foram bloqueadas ou denunciadas.',
    'A restrição termina em 24 dez, 15:30; depois, um administrador precisa retomar o envio pelo QR.',
    'Enquanto isso, envie um modelo aprovado pela API oficial.'
  ])
  expect(linkedBlock(undefined)).toEqual([])
})

describe('templates', () => {
  const template = (change: Partial<WhatsAppTemplate>) =>
    ({
      name: 'aviso',
      status: 'APPROVED',
      category: 'UTILITY',
      header_type: 'TEXT',
      header_content: 'Acordo {{numero}}',
      body_content: 'Olá, {{nome}}. Vence em {{1}}, {{nome}}.',
      component_types: ['HEADER', 'BODY', 'BUTTONS'],
      buttons: [
        { type: 'QUICK_REPLY', text: 'Sim' },
        { type: 'URL', text: 'Ver boleto', url: 'https://pagar.exemplo.invalid/{{1}}' }
      ],
      ...change
    }) as WhatsAppTemplate

  test('only what can be sent from here is offered', async () => {
    jest
      .spyOn(api, 'get')
      .mockResolvedValue([
        template({ name: 'aviso' }),
        template({ name: 'recusado', status: 'REJECTED' }),
        template({ name: 'libredesk_csat_1' }),
        template({ name: 'com-foto', header_type: 'IMAGE' })
      ])
    const offered = await queryClient.fetchQuery(templatesQuery(1))
    expect(offered.map(({ name }) => name)).toEqual(['aviso'])
  })

  test('every blank is asked once, with the name the server expects', () => {
    expect(templateFields(template({})).map(({ key }) => key)).toEqual([
      'body:nome',
      'body:1',
      'header:numero',
      'button_url_1'
    ])
  })

  test('it only goes with every blank filled in', () => {
    const values = {
      'body:nome': 'Ana',
      'body:1': '10/01',
      'header:numero': '7',
      button_url_1: 'x'
    }
    const isReady = (filled: Record<string, string>) =>
      isTemplateReady(template({}), { values: filled, document: null })
    expect(isReady(values)).toBe(true)
    expect(isReady({ ...values, 'body:1': ' ' })).toBe(false)
  })

  test('one with a document over the text only goes with it, and the others never take one', () => {
    const invoice = template({ header_type: 'DOCUMENT', header_content: '', buttons: [] })
    const values = { 'body:nome': 'Ana', 'body:1': '10/01' }
    const document = { id: 41, filename: 'fatura.pdf' } as StagedMedia
    expect(isTemplateReady(invoice, { values, document: null })).toBe(false)
    expect(isTemplateReady(invoice, { values, document })).toBe(true)
    expect(templateRequest(invoice, { values, document })).toEqual({
      whatsapp_template_id: invoice.id,
      whatsapp_template_params: values,
      attachments: [41]
    })
    // Chosen for the template before this one.
    const plain = template({ header_type: 'NONE', buttons: [] })
    expect(templateRequest(plain, { values, document }).attachments).toEqual([])
  })

  test('the preview shows what was filled in, and the blanks still open', () => {
    expect(templatePreview('Olá, {{nome}}. Vence em {{1}}.', { 'body:nome': 'Ana' })).toBe(
      'Olá, Ana. Vence em {{1}}.'
    )
  })
})
