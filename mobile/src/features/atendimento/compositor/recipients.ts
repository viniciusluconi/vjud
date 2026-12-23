import type { Conversation, Message } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { isEmail } from '@/lib/text'
import {
  computeRecipientsFromMessage,
  extractEmailAddress,
  resolveEmailSender,
  sendableAddresses
} from '@/shared/atendimento'

// Who gets the answer to an e-mail. It starts from who was in the last message, as in the web.

/** The copies of an e-mail, with commas. Null while there is no line for them. */
export interface Copies {
  cc: string | null
  bcc: string | null
}

export interface Recipients extends Copies {
  from: string
  /** With commas too. */
  to: string
}

type EmailConversation = Pick<
  Conversation,
  'inbox_mail' | 'inbox_reply_to' | 'inbox_aliases' | 'contact'
>

/** recipientsOf fills the fields from the conversation's messages, the newest first. */
export function recipientsOf(conversation: EmailConversation, messages: Message[]): Recipients {
  const { inbox_mail: own, inbox_aliases: aliases, inbox_reply_to: replyTo, contact } = conversation
  const senders = sendableAddresses(own, aliases)
  const open = messages.filter((message) => message.type !== 'activity' && !message.private)
  const latest = open.find((message) => !message.meta.is_automated)
  const sent = open.find((message) => message.type === 'outgoing') ?? latest
  const { from, to, cc } = latest?.meta ?? {}
  const answer = computeRecipientsFromMessage(
    // Before the first message, it goes to the contact.
    { type: latest?.type ?? 'outgoing', meta: { from: plain(from), to: plain(to), cc: plain(cc) } },
    contact.email ?? '',
    [...senders, ...(aliases ?? []).map(({ email }) => email), replyTo]
  )
  return {
    from: resolveEmailSender(sent, senders),
    to: answer.to.join(', '),
    cc: answer.cc.join(', ') || null,
    bcc: null
  }
}

/** The fields take an address without the name that may come with it: "Nome <mail@dominio>". */
const plain = (addresses: string[] | undefined) => (addresses ?? []).map(extractEmailAddress)

/** split lists the addresses of a field. */
export const split = (text: string | null | undefined) =>
  (text ?? '')
    .split(',')
    .map((address) => address.trim())
    .filter(Boolean)

const FIELDS = ['to', 'cc', 'bcc'] as const

type InFields<Value> = Partial<Record<(typeof FIELDS)[number], Value>>

/** invalidRecipients says what is wrong in each field. */
export function invalidRecipients(recipients: InFields<string | null>) {
  const errors: InFields<string> = {}
  for (const field of FIELDS) {
    const wrong = split(recipients[field]).filter((address) => !isEmail(address))
    if (wrong.length) {
      errors[field] = t('app.composer.invalidEmails', { emails: wrong.join(', ') }, wrong.length)
    }
  }
  return errors
}
