import type { LinkedReady, WhatsAppTemplate } from '@/api/types/atendimento'
import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import {
  linkedBlock,
  templateFields,
  templatePreview,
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

describe('why the linked phone does not send', () => {
  const lines = (status: Partial<LinkedReady>) =>
    linkedBlock({ ready: false, allowed: false, auto_resume: false, ...status })

  test('nothing to say without one, or while it sends', () => {
    expect(linkedBlock(undefined)).toEqual([])
    expect(lines({ code: 'unlinked' })).toEqual([])
    expect(lines({ ready: true, code: 'rate_limited' })).toEqual([])
  })

  test('the reason, when it comes back and what to do meanwhile', () => {
    expect(lines({ code: 'hourly_limit', auto_resume: true })).toEqual([
      'O limite de novos contatos por hora pelo aparelho vinculado foi atingido.',
      'O envio pelo aparelho vinculado volta sozinho quando o bloqueio terminar.',
      'Enquanto isso, envie um modelo aprovado pela API oficial.'
    ])
    expect(lines({ code: 'spam_flagged', until: '2026-12-24T15:30:00' })[1]).toBe(
      'A restrição termina em 24 dez, 15:30; depois, um administrador precisa retomar o envio pelo QR.'
    )
    expect(lines({ code: 'awaiting_confirmation', kind: 'temporary_ban' })).toHaveLength(3)
  })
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
        template({ name: 'com-foto', header_type: 'IMAGE' }),
        template({ name: 'codigo', category: 'AUTHENTICATION' }),
        template({ name: 'catalogo', buttons: [{ type: 'CATALOG' }] })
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

  test('the preview shows what was filled in, and the blanks still open', () => {
    expect(templatePreview('Olá, {{nome}}. Vence em {{1}}.', { 'body:nome': 'Ana' })).toBe(
      'Olá, Ana. Vence em {{1}}.'
    )
  })
})
