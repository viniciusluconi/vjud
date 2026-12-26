// What the composer holds, laid out as the messages the contact receives.
import { hasInlineImage } from '@main/composables/useInlineImageUpload'
import { WHATSAPP_CHANNEL } from './whatsappTemplate'
import { whatsAppMediaKind } from './whatsappMedia'

/**
 * A staged file: { record } once the server has it, { file, uploaded } while it uploads, uploaded being the promise
 * of its record. A record of this session keeps its file, to be shown without asking the server for it.
 */
const kindOf = (entry) => whatsAppMediaKind(entry.record?.content_type || entry.file?.type)

/**
 * messageParts splits a message into the ones that go out. WhatsApp takes one file per message, so a reply with
 * several is sent as several, the text riding on the first; an audio file takes no text, which then goes ahead of it.
 */
export function messageParts ({ conversation, type, html = '', text = '', files = [] }) {
  const hasBody = text.trim().length > 0 || hasInlineImage(html)
  const body = hasBody ? { html, text } : { html: '', text: '' }
  if (!hasBody && files.length === 0) return []
  if (type !== 'reply' || conversation.inbox_channel !== WHATSAPP_CHANNEL || files.length === 0) {
    return [{ ...body, files }]
  }
  const parts = files.map((entry) => ({ html: '', text: '', files: [entry] }))
  if (hasBody && kindOf(files[0]) === 'audio') return [{ ...body, files: [] }, ...parts]
  Object.assign(parts[0], body)
  return parts
}

// mentionsIn lists who a private note mentions, each once, as the server takes them.
export function mentionsIn (html) {
  const found = new Map()
  const { body } = new window.DOMParser().parseFromString(html || '', 'text/html')
  for (const node of body.querySelectorAll('span[data-id][data-type="agent"], span[data-id][data-type="team"]')) {
    const mention = { id: Number(node.dataset.id), type: node.dataset.type }
    if (mention.id > 0) found.set(`${mention.type}-${mention.id}`, mention)
  }
  return [...found.values()]
}
