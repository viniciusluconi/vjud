import type { Href } from 'expo-router'

import type { JunoFile, JunoMessage, JunoQuote, JunoStep } from '@/api/types/juno'
import { t } from '@/i18n'
import { formatDay } from '@/lib/dates'
import { oneLine } from '@/lib/text'
import { routeOfWebPath, routes } from '@/navigation/routes'
import { conversationMatchesSearch } from '@/shared/atendimento'
import { htmlToText } from '@/ui/RichText'
import type { RowItem } from '../atendimento/lista/listData'

// What the pieces of the conversation with Juno share about its messages: the web's rules
// (features/juno/junoMessages.js), with the phone's texts and screens.

export const isMine = ({ role }: Pick<JunoMessage, 'role'>) => role === 'user'

/** isWriting tells whether this answer is in line or being written. */
export const isWriting = ({ status }: JunoMessage) => status === 'queued' || status === 'running'

/** isActive tells whether Juno still owes this answer: it waits its turn, is being written or asks for a yes. */
export const isActive = (message: JunoMessage) => isWriting(message) || message.status === 'waiting'

/** authorOf names who wrote it. */
export const authorOf = (message: Pick<JunoMessage, 'role'>) =>
  t(isMine(message) ? 'globals.terms.you' : 'juno.name')

export const filesOf = ({ attachments }: JunoMessage): JunoFile[] => attachments ?? []

// ---------------------------------------------------------------- steps

/** toolSteps are the ones the person can look into. One without a tool is Juno thinking aloud. */
export const toolSteps = ({ steps }: JunoMessage) => (steps ?? []).filter(({ tool }) => tool)

/** actionSteps are what Juno changed or sent, which the answer itself shows. */
export const actionSteps = (message: JunoMessage) =>
  toolSteps(message).filter(({ action, status }) => action && status !== 'running')

/** currentStep is what Juno is doing right now, in words, or ''. */
export const currentStep = ({ steps }: JunoMessage) =>
  (steps ?? []).filter(({ status }) => status === 'running').at(-1)?.label ?? ''

/** stepRoute is where a step can be seen in the app, or null. */
export function stepRoute({ conversation_uuid: conversation, url }: JunoStep): Href | null {
  if (conversation) return routes.conversation(conversation)
  return url ? routeOfWebPath(url) : null
}

// ---------------------------------------------------------------- joining

/**
 * latest is the newer of two versions of a message. The text of an answer that is being written arrives by itself, ahead
 * of what the server keeps.
 */
function latest(known: JunoMessage, arrived: JunoMessage) {
  const age = Date.parse(arrived.updated_at) - Date.parse(known.updated_at)
  if (age) return age > 0 ? arrived : known
  return isWriting(arrived) && arrived.html.length > known.html.length ? arrived : known
}

/** mergeMessages adds messages to a list, or puts newer versions in their place, oldest first. */
export function mergeMessages(messages: JunoMessage[], arrived: JunoMessage[]): JunoMessage[] {
  const all = new Map(messages.map((message) => [message.uuid, message]))
  for (const message of arrived) {
    const known = all.get(message.uuid)
    all.set(message.uuid, known ? latest(known, message) : message)
  }
  return [...all.values()].sort((a, b) => a.id - b.id)
}

/** What is known of the conversation: from its last message back, without gaps. */
export interface Chat {
  /** Oldest first, as the server sends them. */
  messages: JunoMessage[]
  hasMore: boolean
}

/** joinNewest puts the newest page over what was known. What was deleted elsewhere is not in it any more. */
export function joinNewest(chat: Chat | undefined, page: Chat): Chat {
  const before = chat?.messages ?? []
  const uuids = new Set(page.messages.map(({ uuid }) => uuid))
  // So much was written meanwhile that there is a gap: what is before it is read again when the person goes back.
  if (!chat || !before.some(({ uuid }) => uuids.has(uuid))) return page
  const from = page.messages[0]!.id
  const kept = before.filter(({ id, uuid }) => id < from || uuids.has(uuid))
  return { ...chat, messages: mergeMessages(kept, page.messages) }
}

const ANSWERED = ['waiting', 'done', 'failed']

/** newAnswers are the ones that ended, or stopped to ask for a yes, since the conversation was known. */
export function newAnswers(before: JunoMessage[], now: JunoMessage[]): JunoMessage[] {
  const known = new Map(before.map(({ uuid, status }) => [uuid, status]))
  const newest = before.at(-1)?.id ?? 0
  return now.filter(
    (message) =>
      !isMine(message) &&
      ANSWERED.includes(message.status) &&
      (known.has(message.uuid) ? known.get(message.uuid) !== message.status : message.id > newest)
  )
}

/**
 * withJunoRow puts Juno's last message in its place among the conversations: under the pinned ones, the newest first.
 * With others still to be read, one that is older than all of them waits for its place.
 */
export function withJunoRow<R extends Pick<RowItem, 'pinned' | 'last_message_at'>>(
  rows: R[],
  message: JunoMessage,
  hasMore: boolean
): (R | JunoMessage)[] {
  const at = Date.parse(message.created_at)
  const older = rows.findIndex(
    ({ pinned, last_message_at: last }) => !pinned && !(last && Date.parse(last) > at)
  )
  if (older < 0) return hasMore ? rows : [...rows, message]
  return [...rows.slice(0, older), message, ...rows.slice(older)]
}

/** isFoundBy tells whether what was typed is in Juno's name, by the rule of the other conversations. */
export const isFoundBy = (term: string) =>
  term !== '' && conversationMatchesSearch({ contact: { first_name: t('juno.name') } }, term)

// ---------------------------------------------------------------- in words

const FILE_KINDS = new Map([
  ['image', 'globals.terms.image'],
  ['video', 'globals.terms.video'],
  ['audio', 'globals.terms.audio']
] as const)

/** previewOf is a message in one line, as a list shows it. */
export function previewOf(message: JunoMessage): string {
  if (isMine(message)) {
    const [kind] = (filesOf(message)[0]?.content_type ?? '').split('/')
    return oneLine(message.content) || t(FILE_KINDS.get(kind as 'image') ?? 'globals.terms.file', 1)
  }
  if (isWriting(message)) return t('globals.terms.typing')
  if (message.status === 'waiting') return approvalTitle(message)
  if (message.status === 'failed') return failureOf(message)
  return oneLine(withoutMarks(message.html)) || t('juno.stopped')
}

/** withoutMarks is the text of an answer without WhatsApp's own marks for bold and the like. */
const withoutMarks = (html: string) =>
  htmlToText(html.replace(/<\/?(?:strong|b|em|i|s|del|strike|code)\b[^>]*>/gi, ''))

export const approvalTitle = ({ approval }: JunoMessage) =>
  t(`juno.approval.${approval?.reason ?? 'outside'}`)

export const failureOf = ({ error }: JunoMessage) =>
  error || t('globals.messages.somethingWentWrong')

/** quoteOf is what a reply to a message shows of it. */
export const quoteOf = ({ uuid, role, content }: JunoMessage): JunoQuote => ({
  uuid,
  role,
  text: content
})

/** plainAnswer is an answer without the marks of the Markdown Juno writes in. */
const plainAnswer = (text: string) =>
  text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[ \t]*(?:#{1,6}|>|[-*+]|```.*)(?:[ \t]+|$)/gm, '')
    .replace(/\*\*|__|~~|`/g, '')
    .trim()

export const quoteText = ({ role, text }: JunoQuote) => (role === 'user' ? text : plainAnswer(text))

/** textOf is a message to paste elsewhere: an answer in plain text, with the bullets of its lists, or why it failed. */
export const textOf = (message: JunoMessage) =>
  isMine(message)
    ? message.content.trim()
    : plainAnswer(message.content.replace(/^([ \t]*)[-*+][ \t]+/gm, '$1• ')) || message.error

/** exportText is the conversation as WhatsApp exports one: a line per message, with its date and who wrote it. */
export const exportText = (messages: JunoMessage[]) =>
  messages
    .map((message) => {
      const files = filesOf(message).map(({ name }) => `${name} (${t('juno.attached')})`)
      const done = actionSteps(message).map(({ label }) => label)
      const text =
        [...files, textOf(message), ...done].filter(Boolean).join('\n') || previewOf(message)
      return `${formatDay(message.created_at, 'dd/MM/yyyy, HH:mm')} - ${authorOf(message)}: ${text}`
    })
    .join('\n')
