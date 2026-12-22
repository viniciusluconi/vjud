import type { Conversation, Message } from '@/api/types/atendimento'
import { t } from '@/i18n'

// Who gets the answer to an e-mail. It starts from who was in the last message, as the web does
// (utils/email-recipients.js and email-sender.js).

export type RecipientField = 'to' | 'cc' | 'bcc'

/** What is written in the fields, with commas. */
export interface Recipients extends Record<RecipientField, string> {
  from: string
}

type EmailConversation = Pick<
  Conversation,
  'inbox_mail' | 'inbox_reply_to' | 'inbox_aliases' | 'contact'
>

/** "Nome <mail@dominio>" is "mail@dominio". */
const addressOf = (text: string | null | undefined) =>
  (/<([^>]+)>/.exec(text ?? '')?.[1] ?? text ?? '').trim()

/** The server marks our address with the conversation, to know what an answer is about. */
const withoutMark = (address: string) =>
  address.replace(/\+conv-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[a-f0-9]{4}-[a-f0-9]{12}@/i, '@')

/** sendersOf lists the addresses the office may write from. The first is the inbox's own. */
export const sendersOf = ({ inbox_mail: own, inbox_aliases: aliases }: EmailConversation) =>
  [
    addressOf(own),
    ...(aliases ?? [])
      .filter((alias) => alias.verification_status === 'verified' || alias.verified_at)
      .map(({ email }) => email)
  ]
    .filter(Boolean)
    .map((address) => address.toLowerCase())

/** recipientsOf fills the fields from the conversation's messages, the newest first. */
export function recipientsOf(conversation: EmailConversation, messages: Message[]): Recipients {
  const { inbox_aliases: aliases, inbox_reply_to: replyTo, contact } = conversation
  const senders = sendersOf(conversation)
  const email = contact.email ?? ''
  const open = messages.filter((message) => message.type !== 'activity' && !message.private)
  const latest = open.find((message) => !message.meta.is_automated)
  const [from, to, cc] = [latest?.meta.from, latest?.meta.to, latest?.meta.cc].map((list) =>
    (list ?? []).map(addressOf)
  ) as [string[], string[], string[]]
  const received = latest?.type === 'incoming'

  const main = received ? from : to
  const recipients = main.length ? main : email ? [email] : []
  // Whoever else got the message stays in the conversation, and the contact too when somebody else wrote.
  const copies = received ? [...cc, ...to] : [...cc]
  if (received && email && ![...recipients, ...copies].includes(email)) copies.push(email)

  const ours = [...senders, ...(aliases ?? []).map((alias) => alias.email), replyTo]
    .filter(Boolean)
    .map((address) => address.toLowerCase())
  const others = (list: string[]) =>
    [...new Set(list)]
      .filter((address) => address && !ours.includes(withoutMark(address).toLowerCase()))
      .join(', ')

  const sent = open.find((message) => message.type === 'outgoing') ?? latest
  const used = addressOf(sent?.type === 'incoming' ? sent.meta.inbox_address : sent?.meta.send_from)
  return {
    from: senders.find((address) => address === used.toLowerCase()) ?? senders[0] ?? '',
    to: others(recipients),
    cc: others(copies),
    bcc: ''
  }
}

export const split = (text: string) =>
  text
    .split(',')
    .map((address) => address.trim())
    .filter(Boolean)

const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** invalidRecipients says what is wrong in each field. */
export function invalidRecipients(recipients: Recipients): Partial<Record<RecipientField, string>> {
  const errors: Partial<Record<RecipientField, string>> = {}
  for (const field of ['to', 'cc', 'bcc'] as const) {
    const wrong = split(recipients[field]).filter((address) => !ADDRESS.test(address))
    if (wrong.length) {
      errors[field] = t('app.composer.invalidEmails', { emails: wrong.join(', ') }, wrong.length)
    }
  }
  return errors
}
