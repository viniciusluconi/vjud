import { queryOptions } from '@tanstack/react-query'

import { api } from '@/api/client'
import { isUncertain } from '@/api/errors'
import type {
  ContactSearchResult,
  Conversation,
  ConversationResult,
  CursorPage,
  Inbox,
  UUID,
  WhatsAppOpenConversation,
  WhatsAppTemplate
} from '@/api/types/atendimento'
import { t } from '@/i18n'
import { toHtml } from '../compositor/text'
import { templateFields } from '../compositor/whatsapp'
import type { EmailDraft, WhatsAppDraft } from './draft'

// Creating a conversation: what is asked of the server, and finding out what became of it when the answer is lost.

// ---------------------------------------------------------------- what goes in it

/** addressesOf lists what an e-mail inbox may write from: its own address first, then the confirmed ones. */
export function addressesOf(inbox: Pick<Inbox, 'from' | 'aliases'> | undefined): string[] {
  if (!inbox) return []
  const own = /<([^>]+)>/.exec(inbox.from)?.[1] ?? inbox.from
  const confirmed = (inbox.aliases ?? []).filter(
    (alias) => alias.verification_status === 'verified' || alias.verified_at
  )
  return [own, ...confirmed.map((alias) => alias.email)]
    .map((address) => address.trim().toLowerCase())
    .filter(Boolean)
}

const splitAddresses = (text: string | null) =>
  (text ?? '')
    .split(',')
    .map((address) => address.trim())
    .filter(Boolean)

const isAddress = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)

export type EmailProblems = Partial<
  Record<'inbox' | 'to' | 'cc' | 'bcc' | 'firstName' | 'subject' | 'text', string>
>

/** emailProblems says what is missing or wrong in an e-mail, by field. */
export function emailProblems(draft: EmailDraft, inbox: Inbox | undefined): EmailProblems {
  const wrongAddress = t('validation.invalidEmail')
  const problems: EmailProblems = {}
  if (!inbox) problems.inbox = t('app.newConversation.inboxRequired')
  if (!isAddress(draft.to.trim())) problems.to = wrongAddress
  if (!splitAddresses(draft.cc).every(isAddress)) problems.cc = wrongAddress
  if (!splitAddresses(draft.bcc).every(isAddress)) problems.bcc = wrongAddress
  if (!draft.firstName.trim()) problems.firstName = t('app.newConversation.nameRequired')
  if (!draft.subject.trim()) problems.subject = t('validation.subjectCannotBeEmpty')
  if (!draft.text.trim()) problems.text = t('validation.messageCannotBeEmpty')
  return problems
}

/** emailBody is the request for an e-mail. */
export function emailBody(draft: EmailDraft, inbox: Inbox) {
  const addresses = addressesOf(inbox)
  return {
    inbox_id: inbox.id,
    send_from: addresses.includes(draft.from) ? draft.from : (addresses[0] ?? ''),
    contact_email: draft.to.trim(),
    cc: splitAddresses(draft.cc),
    bcc: splitAddresses(draft.bcc),
    first_name: draft.firstName.trim(),
    last_name: draft.lastName.trim(),
    external_user_id: draft.contact?.external_user_id || undefined,
    // What was typed here never changes a contact the office already has.
    reuse_contact: true,
    team_id: draft.team,
    agent_id: draft.agent,
    subject: draft.subject.trim(),
    content:
      draft.source?.text === draft.text
        ? draft.source.html
        : toHtml(draft.text, draft.tokens, { rich: true }),
    attachments: draft.files.flatMap(({ id }) => (id === undefined ? [] : [id])),
    initiator: 'agent'
  }
}

/** isTemplateReady tells whether every blank of the template was filled in. */
export const isTemplateReady = (template: WhatsAppTemplate, values: Record<string, string>) =>
  templateFields(template).every(({ key }) => values[key]?.trim())

/** whatsAppBody is the request for a WhatsApp conversation, which always begins with a template. */
export function whatsAppBody(draft: WhatsAppDraft, inbox: Inbox, template: WhatsAppTemplate) {
  const { contact, values } = draft
  return {
    inbox_id: inbox.id,
    team_id: draft.team,
    agent_id: draft.agent,
    whatsapp_template_id: template.id,
    whatsapp_template_params: Object.fromEntries(
      templateFields(template).map(({ key }) => [key, values[key] ?? ''])
    ),
    ...(contact
      ? { contact_id: contact.id }
      : {
          first_name: draft.firstName.trim(),
          last_name: draft.lastName.trim(),
          phone_number: draft.number.trim(),
          phone_number_country_code: draft.country
        })
  }
}

export type NewConversationBody = ReturnType<typeof emailBody> | ReturnType<typeof whatsAppBody>

// ---------------------------------------------------------------- asking

/** The WhatsApp conversation a contact already has in an inbox: there is only one. */
export const openConversationQuery = (contact: number, inbox: number) =>
  queryOptions({
    queryKey: ['conversa-aberta', contact, inbox],
    queryFn: ({ signal }) =>
      api.get<WhatsAppOpenConversation>(`/api/v1/whatsapp/contacts/${contact}/open-conversation`, {
        query: { inbox_id: inbox },
        signal
      })
  })

const CREATE_TIMEOUT = 30_000
/** The server may still be creating it when the connection drops. */
const LOOK_AFTER = [1500, 3000]

const pause = (time: number) => new Promise((resolve) => setTimeout(resolve, time))

/**
 * createConversation asks for the conversation once, and gives its address. When the answer is lost it looks for
 * the conversation; an uncertain error means that it was not found, and nobody knows.
 */
export async function createConversation(
  body: NewConversationBody,
  find: () => Promise<UUID | undefined>
): Promise<UUID> {
  try {
    return (
      await api.post<Conversation>('/api/v1/conversations', body, { timeout: CREATE_TIMEOUT })
    ).uuid
  } catch (error) {
    if (!isUncertain(error)) throw error
    for (const time of LOOK_AFTER) {
      await pause(time)
      const found = await find().catch(() => undefined)
      if (found) return found
    }
    throw error
  }
}

/** The phone's clock and the server's are never the same. */
const CLOCK_MARGIN = 2 * 60_000

/** traceOf is how an e-mail sent now is found later, if its answer is lost. */
export const traceOf = (draft: EmailDraft, inbox: Inbox): NonNullable<EmailDraft['doubt']> => ({
  at: Date.now(),
  inbox: inbox.name,
  to: draft.to.trim(),
  subject: draft.subject.trim()
})

/** findEmail looks for the conversation an e-mail without an answer may have created. */
export async function findEmail({
  at,
  inbox,
  to,
  subject
}: NonNullable<EmailDraft['doubt']>): Promise<UUID | undefined> {
  const { results } = await api.get<CursorPage<ConversationResult>>(
    '/api/v1/search/conversations',
    {
      query: { query: to, sort: 'started_last', page_size: 10 }
    }
  )
  return results.find(
    (item) =>
      item.inbox_name === inbox &&
      // The server puts the conversation's number after the subject.
      item.subject?.startsWith(subject) &&
      Date.parse(item.created_at) >= at - CLOCK_MARGIN
  )?.uuid
}

const digitsOf = (text: string | null) => (text ?? '').replace(/\D/g, '')

/** findWhatsApp looks for the conversation the number may have now. */
export async function findWhatsApp({
  inbox,
  contact,
  number
}: NonNullable<WhatsAppDraft['doubt']>): Promise<UUID | undefined> {
  const digits = digitsOf(number)
  const isSame = ({ phone_number: other }: ContactSearchResult) => {
    const known = digitsOf(other)
    return known !== '' && (digits.endsWith(known) || known.endsWith(digits))
  }
  const ids = contact
    ? [contact]
    : (
        await api.get<ContactSearchResult[]>('/api/v1/contacts/search', {
          // Without the codes of the country and of the area, which may have been typed in another way.
          query: { query: digits.slice(-8) }
        })
      )
        .filter(isSame)
        .map((item) => item.id)
  for (const id of ids) {
    const { uuid } = await api.get<WhatsAppOpenConversation>(
      `/api/v1/whatsapp/contacts/${id}/open-conversation`,
      { query: { inbox_id: inbox } }
    )
    if (uuid) return uuid
  }
  return undefined
}
