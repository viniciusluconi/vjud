import { queryOptions } from '@tanstack/react-query'

import { api } from '@/api/client'
import type { Conversation, LinkedReady, WhatsAppTemplate } from '@/api/types/atendimento'
import { t, tAny } from '@/i18n'
import { formatDay } from '@/lib/dates'
import {
  extractPlaceholders,
  hasDocumentHeader,
  linkedBlockLines,
  PLACEHOLDER_PATTERN,
  placeholderLabel,
  supportsWhatsAppTemplateContent,
  WHATSAPP_WINDOW_MS,
  whatsAppWindowInboundAt
} from '@/shared/atendimento'
import type { StagedMedia } from './content'

// WhatsApp only lets the office write freely for 24 hours after the contact's last message. Later on, only a
// template approved by Meta goes out, or a message by the phone where the WhatsApp Business app is.

const HOUR = 60 * 60_000
const CLOSING_SOON = 4 * HOUR

/** windowLeft is how long the office may still write, in milliseconds; 0 when it no longer may. */
export const windowLeft = (
  conversation: Pick<Conversation, 'contact_last_inbound_at'>,
  now = Date.now()
) => Math.max(0, whatsAppWindowInboundAt(conversation) + WHATSAPP_WINDOW_MS - now)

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

/** linkedBlock explains why the linked phone does not send. Empty when there is none, or when it sends. */
export const linkedBlock = (status: LinkedReady | undefined) =>
  linkedBlockLines(status, tAny, (date) => formatDay(date, 'd MMM, HH:mm'))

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

/** Approved by Meta, and with nothing the server cannot fill. The survey's own template is not for people. */
const isUsable = (template: WhatsAppTemplate) =>
  template.status === 'APPROVED' &&
  !template.name.startsWith('libredesk_csat_') &&
  supportsWhatsAppTemplateContent(template)

const upper = (text: string | null | undefined) => (text ?? '').toUpperCase()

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
    label: placeholderLabel(name),
    part
  })
  return [
    ...extractPlaceholders([body]).map(field('body', t('globals.terms.body'))),
    ...(upper(headerType) === 'TEXT'
      ? extractPlaceholders([header]).map(field('header', t('globals.terms.header')))
      : []),
    ...(buttons ?? []).flatMap(({ type, text, url }, index) => {
      const variables = upper(type) === 'URL' ? extractPlaceholders([url]) : []
      if (!variables.length) return []
      return [
        {
          key: `button_url_${index}`,
          label: text || url || '',
          // Only the end of the address is written, not all of it.
          placeholder: variables.map(placeholderLabel).join(' ')
        }
      ]
    })
  ]
}

/** What a person fills a template with: its blanks, by their names, and the PDF some carry. */
export interface TemplateFill {
  values: Record<string, string>
  document: StagedMedia | null
}
export const UNFILLED: TemplateFill = { values: {}, document: null }

/** isTemplateReady tells whether nothing is missing in a template. */
export const isTemplateReady = (template: WhatsAppTemplate, { values, document }: TemplateFill) =>
  templateFields(template).every(({ key }) => values[key]?.trim()) &&
  (!hasDocumentHeader(template) || Boolean(document))

/** templateRequest is how a template goes to the server, in a conversation or in a new one. */
export const templateRequest = (
  template: WhatsAppTemplate,
  { values, document }: TemplateFill
) => ({
  whatsapp_template_id: template.id,
  whatsapp_template_params: Object.fromEntries(
    templateFields(template).map(({ key }) => [key, values[key] ?? ''])
  ),
  attachments: hasDocumentHeader(template) && document ? [document.id] : []
})

/** templatePreview is the text of a template, or its header, with what was already filled in. */
export const templatePreview = (
  text: string,
  values: Record<string, string>,
  part: 'body' | 'header' = 'body'
) => text.replace(PLACEHOLDER_PATTERN, (blank, name) => values[`${part}:${name}`] || blank)
