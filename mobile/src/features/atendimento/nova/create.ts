import { queryOptions } from '@tanstack/react-query'

import { api } from '@/api/client'
import { isOffline, isUncertain } from '@/api/errors'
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
import { digitsOf, isEmail } from '@/lib/text'
import { sendableAddresses } from '@/shared/atendimento'
import { htmlOf } from '../compositor/content'
import { invalidRecipients, split } from '../compositor/recipients'
import { templateRequest } from '../compositor/whatsapp'
import type { EmailDraft, WhatsAppDraft } from './draft'

// Creating a conversation: what is asked of the server, and finding out what became of it when the answer is lost.

// ---------------------------------------------------------------- what goes in it

export type EmailProblems = Partial<
  Record<'inbox' | 'to' | 'cc' | 'bcc' | 'firstName' | 'subject' | 'text', string>
>

/** emailProblems says what is missing or wrong in an e-mail, field by field, in the order of the form. */
export function emailProblems(draft: EmailDraft, inbox: Inbox | undefined): EmailProblems {
  const { to, cc, bcc } = draft
  const problems: EmailProblems = {}
  if (!isEmail(to.trim())) problems.to = t('validation.invalidEmail')
  Object.assign(problems, invalidRecipients({ cc, bcc }))
  if (!draft.firstName.trim()) problems.firstName = t('app.newConversation.nameRequired')
  if (!inbox) problems.inbox = t('app.newConversation.inboxRequired')
  if (!draft.subject.trim()) problems.subject = t('validation.subjectCannotBeEmpty')
  if (!draft.text.trim()) problems.text = t('validation.messageCannotBeEmpty')
  return problems
}

/** emailBody is the request for an e-mail. */
export function emailBody(draft: EmailDraft, inbox: Inbox) {
  const addresses = sendableAddresses(inbox.from, inbox.aliases)
  return {
    inbox_id: inbox.id,
    send_from: addresses.includes(draft.from) ? draft.from : (addresses[0] ?? ''),
    contact_email: draft.to.trim(),
    cc: split(draft.cc),
    bcc: split(draft.bcc),
    first_name: draft.firstName.trim(),
    last_name: draft.lastName.trim(),
    external_user_id: draft.contact?.external_user_id || undefined,
    // What was typed here never changes a contact the office already has.
    reuse_contact: true,
    team_id: draft.team,
    agent_id: draft.agent,
    subject: draft.subject.trim(),
    content: htmlOf(draft, true),
    attachments: draft.files.flatMap(({ media }) => media?.id ?? []),
    initiator: 'agent'
  }
}

/** Who a WhatsApp conversation is with: a contact, or somebody who becomes one. */
export interface Person {
  contact: { id: number } | null
  number: string
  /** ISO code. */
  country: string
  firstName: string
  lastName: string
}

const personOf = ({ contact, number, country, firstName, lastName }: Person) =>
  contact
    ? { contact_id: contact.id }
    : {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        phone_number: number.trim(),
        phone_number_country_code: country
      }

/** chatBody is the request for a conversation that begins with a text of one's own, by the linked phone. */
export const chatBody = (
  target: Person & { inbox: number },
  text: string,
  agent: number | null
) => ({
  inbox_id: target.inbox,
  agent_id: agent,
  whatsapp_text: text,
  ...personOf(target)
})

/** whatsAppBody is the request for a WhatsApp conversation that begins with a template. */
export const whatsAppBody = (draft: WhatsAppDraft, inbox: Inbox, template: WhatsAppTemplate) => ({
  inbox_id: inbox.id,
  team_id: draft.team,
  agent_id: draft.agent,
  ...templateRequest(template, draft),
  ...personOf(draft)
})

export type NewConversationBody = ReturnType<
  typeof emailBody | typeof whatsAppBody | typeof chatBody
>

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

type EmailTrace = NonNullable<EmailDraft['doubt']>

/** lookAlikes are the conversations that may be this e-mail's, the last one first. */
async function lookAlikes({ at, inbox, to, subject }: Omit<EmailTrace, 'known'>) {
  const { results } = await api.get<CursorPage<ConversationResult>>(
    '/api/v1/search/conversations',
    {
      query: { query: to, sort: 'started_last', page_size: 10 }
    }
  )
  return results
    .filter(
      (item) =>
        item.inbox_name === inbox &&
        // The server puts the conversation's number after the subject.
        item.subject?.startsWith(subject) &&
        Date.parse(item.created_at) >= at - CLOCK_MARGIN
    )
    .map(({ uuid }) => uuid)
}

/**
 * traceOf is how an e-mail about to be sent is found later, if its answer is lost. The same person may have been
 * written to a moment ago, about the same thing: what is there already is not this one.
 */
export async function traceOf(draft: EmailDraft, inbox: Inbox): Promise<EmailTrace> {
  const trace = {
    at: Date.now(),
    inbox: inbox.name,
    to: draft.to.trim(),
    subject: draft.subject.trim()
  }
  const known = await lookAlikes(trace).catch((error: unknown) => {
    // Nothing would be sent now. Any other failure happens again when it is looked for, and finds nothing.
    if (isOffline(error)) throw error
    return []
  })
  return { ...trace, known }
}

/** findEmail looks for the conversation an e-mail without an answer may have created. */
export const findEmail = async (trace: EmailTrace): Promise<UUID | undefined> =>
  (await lookAlikes(trace)).find((uuid) => !trace.known.includes(uuid))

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
