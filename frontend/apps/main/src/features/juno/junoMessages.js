// What the pieces of the conversation with Juno share about its messages.

import { getTextFromHTML } from '@shared-ui/utils/string.js'

export const isMine = (message) => message?.role === 'user'

/** Whether this answer is in line or being written. */
export const isWriting = (message) => ['queued', 'running'].includes(message?.status)

/** Whether Juno still owes this answer: it waits its turn, is being written or asks for a yes. */
export const isActive = (message) => isWriting(message) || message?.status === 'waiting'

/** The steps the agent can look into; one without a tool is Juno thinking aloud. */
export const toolSteps = (message) => (message?.steps || []).filter((step) => step.tool)

/** What Juno changed or sent, which the answer itself shows. */
export const actionSteps = (message) => toolSteps(message).filter((step) => step.action && step.status !== 'running')

/** What Juno is doing right now, in words, or ''. */
export const currentStep = (message) =>
  (message?.steps || []).findLast((step) => step.status === 'running')?.label || ''

/** Where a step can be seen in the panel, as a route, or null. */
export const stepRoute = (step) => {
  if (step.conversation_uuid) {
    return { name: 'inbox-conversation', params: { type: 'all', uuid: step.conversation_uuid } }
  }
  return step.url || null
}

/** Adds messages to a list, or puts newer versions in place, oldest first. */
export function mergeMessages (list, incoming, { keep = false } = {}) {
  const byUUID = new Map(list.map((message) => [message.uuid, message]))
  for (const message of incoming) {
    if (!keep || !byUUID.has(message.uuid)) byUUID.set(message.uuid, message)
  }
  return [...byUUID.values()].sort((a, b) => a.id - b.id)
}

const FILE_KINDS = { image: 'globals.terms.image', video: 'globals.terms.video', audio: 'globals.terms.audio' }
const BLOCK_END = /<(?=br|\/(?:p|li|t[dh]|h\d|pre|blockquote)>)/g

/** A message in one line, as the conversation list shows it. */
export function previewText (message, t) {
  if (isMine(message)) {
    const [kind] = (message.attachments?.[0]?.content_type || '').split('/')
    return message.content || t(FILE_KINDS[kind] || 'globals.terms.file')
  }
  if (isWriting(message)) return t('globals.terms.typing')
  if (message.status === 'waiting') return t(`juno.approval.${message.approval?.reason}`)
  if (message.status === 'failed') return message.error
  return getTextFromHTML((message.html || '').replace(BLOCK_END, ' <')) || t('juno.stopped')
}

/** An answer without the marks of the Markdown Juno writes in, for a quote or a line of a list. */
export const plainAnswer = (text) =>
  (text || '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[ \t]*(?:#{1,6}|>|[-*+]|```.*)(?:[ \t]+|$)/gm, '')
    .replace(/\*\*|__|~~|`/g, '')
    .trim()

/** A message to paste elsewhere: an answer in plain text, with the bullets of its lists, or why it failed. */
export const copiedText = (message) =>
  isMine(message)
    ? message.content
    : plainAnswer(message.content?.replace(/^([ \t]*)[-*+][ \t]+/gm, '$1• ')) || message.error || ''

/** The conversation list with Juno's row in its place: under the pinned ones, newest first. */
export function withJunoRow (conversations, row) {
  const at = Date.parse(row.last_message_at)
  const older = conversations.findIndex(({ pinned, last_message_at }) => !pinned && !(Date.parse(last_message_at) > at))
  return older < 0 ? [...conversations, row] : conversations.toSpliced(older, 0, row)
}

const dayOf = (message) => new Date(message.created_at).toDateString()

/** The messages as rows: where a day starts, and which bubble opens a run and has the tail. */
export function messageRows (messages) {
  return messages.map((message, index) => {
    const previous = messages[index - 1]
    const day = !previous || dayOf(previous) !== dayOf(message)
    const tail = day || previous.role !== message.role
    return { message, day, tail, spacing: index === 0 ? '' : tail ? 'mt-3' : 'mt-0.5' }
  })
}

/** The conversation as WhatsApp exports one: a line per message, with its date and who wrote it. */
export function exportText (messages, { locale, t }) {
  const format = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' })
  return messages
    .map((message) => {
      const files = (message.attachments || []).map((file) => `${file.name} (${t('juno.attached')})`)
      const done = actionSteps(message).map((step) => step.label)
      const text = [...files, copiedText(message), ...done].filter(Boolean).join('\n') || previewText(message, t)
      const author = t(isMine(message) ? 'globals.terms.you' : 'juno.name')
      return `${format.format(new Date(message.created_at))} - ${author}: ${text}`
    })
    .join('\n')
}
