import { queryOptions } from '@tanstack/react-query'

import { api } from '@/api/client'
import type { Conversation, LinkedReady, WhatsAppTemplate } from '@/api/types/atendimento'
import { t, tAny } from '@/i18n'
import { formatDay } from '@/lib/dates'

// WhatsApp only lets the office write freely for 24 hours after the contact's last message. Later on, only a
// template approved by Meta goes out, or a message by the phone where the WhatsApp Business app is.

const HOUR = 60 * 60_000
const WINDOW = 24 * HOUR
const CLOSING_SOON = 4 * HOUR

/** windowLeft is how long the office may still write, in milliseconds; 0 when it no longer may. */
export function windowLeft(
  { contact_last_inbound_at: last }: Pick<Conversation, 'contact_last_inbound_at'>,
  now = Date.now()
) {
  return last ? Math.max(0, Date.parse(last) + WINDOW - now) : 0
}

/** windowNotice writes the time left when it is short: "3h 12m". */
export function windowNotice(left: number) {
  if (!left || left > CLOSING_SOON) return null
  const hours = Math.floor(left / HOUR)
  const minutes = Math.floor((left % HOUR) / 60_000)
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`
}

// ---------------------------------------------------------------- the linked phone

/**
 * Whether the inbox's number still writes after the 24 hours, by the phone linked to it. The answer is waited for
 * even when the notice closes: a message may depend on it.
 */
export const linkedQuery = (inbox: number) =>
  queryOptions({
    queryKey: ['aparelho-vinculado', inbox],
    queryFn: () => api.get<LinkedReady>(`/api/v1/whatsapp/linked-device/${inbox}/ready`),
    staleTime: 30_000
  })

const REASON = 'conversation.whatsapp.linkedBlocked.reason.'

/** linkedBlock explains why the linked phone does not send. Empty when there is none, or when it sends. */
export function linkedBlock(status: LinkedReady | undefined): string[] {
  const { ready, code, kind, until, auto_resume: resumes } = status ?? {}
  if (ready || !code || code === 'unlinked') return []
  const reason = tAny(REASON + code)
  const instead = t('conversation.whatsapp.linkedBlocked.useTemplate')
  if (code === 'awaiting_confirmation') {
    return [...(kind ? [tAny(REASON + kind)] : []), reason, instead]
  }
  const time = until ? formatDay(until, 'd MMM, HH:mm') : ''
  if (resumes) {
    return [
      reason,
      time
        ? t('conversation.whatsapp.linkedBlocked.resumesAt', { time })
        : t('conversation.whatsapp.linkedBlocked.autoResume'),
      instead
    ]
  }
  return [
    reason,
    time
      ? t('conversation.whatsapp.linkedBlocked.endsAt', { time })
      : t('conversation.whatsapp.linkedBlocked.needsConfirmation'),
    instead
  ]
}

// ---------------------------------------------------------------- templates

export const templatesQuery = (inbox: number) =>
  queryOptions({
    queryKey: ['modelos', inbox],
    queryFn: async ({ signal }) =>
      (
        await api.get<WhatsAppTemplate[]>('/api/v1/whatsapp/templates', {
          query: { inbox_id: inbox },
          signal
        })
      ).filter(isUsable)
  })

const upper = (text: string | null | undefined) => (text ?? '').toUpperCase()

/** Approved by Meta, and with nothing the server cannot fill. The survey's own template is not for people. */
const isUsable = (template: WhatsAppTemplate) =>
  template.status === 'APPROVED' &&
  !template.name.startsWith('libredesk_csat_') &&
  template.component_types.includes('BODY') &&
  template.component_types.every((type) =>
    ['HEADER', 'BODY', 'FOOTER', 'BUTTONS'].includes(type)
  ) &&
  upper(template.category) !== 'AUTHENTICATION' &&
  ['', 'NONE', 'TEXT'].includes(upper(template.header_type)) &&
  (template.buttons ?? []).every(({ type }) =>
    ['URL', 'PHONE_NUMBER', 'QUICK_REPLY'].includes(upper(type))
  )

const variablesOf = (text: string | null | undefined) => [
  ...new Set([...(text ?? '').matchAll(/\{\{([A-Za-z0-9_]+)\}\}/g)].map(([, name]) => name!))
]

/** A blank of a template, with the name the server gives it. */
interface TemplateField {
  key: string
  label: string
  /** Which part of the message it is in. */
  part?: string
  placeholder?: string
}

export function templateFields({
  body_content: body,
  header_type: headerType,
  header_content: header,
  buttons
}: WhatsAppTemplate): TemplateField[] {
  const field = (prefix: string, part: string) => (name: string) => ({
    key: `${prefix}:${name}`,
    label: `{{${name}}}`,
    part
  })
  return [
    ...variablesOf(body).map(field('body', t('globals.terms.body'))),
    ...(upper(headerType) === 'TEXT'
      ? variablesOf(header).map(field('header', t('globals.terms.header')))
      : []),
    ...(buttons ?? []).flatMap(({ type, text, url }, index) => {
      const variables = upper(type) === 'URL' ? variablesOf(url) : []
      if (!variables.length) return []
      return [
        {
          key: `button_url_${index}`,
          label: text || url || '',
          // Only the end of the address is written, not all of it.
          placeholder: variables.map((name) => `{{${name}}}`).join(' ')
        }
      ]
    })
  ]
}

/** templatePreview is the message with what was already filled in. */
export const templatePreview = (body: string, values: Record<string, string>) =>
  body.replace(/\{\{([A-Za-z0-9_]+)\}\}/g, (blank, name) => values[`body:${name}`] || blank)
