// What WhatsApp lets an agent do with a message (reply quoting it, react, forward, copy, download), and
// the shapes those actions keep in a message's meta: reply_to, the quoted message as it looked,
// and reactions, one per participant.
import { WHATSAPP_CHANNEL, isWhatsAppWindowOpen } from '@main/features/conversation/whatsappTemplate.js'
import { isAudio, isPicture, isVideo } from './attachment/attachmentKinds.js'

// The quick reactions WhatsApp offers above a message, in its order.
export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏']

export const PARTICIPANT_CONTACT = 'contact'
export const PARTICIPANT_AGENT = 'agent'

const isStored = (message) =>
  !!message && !message.meta?.deleted_at && !String(message.uuid || '').startsWith('pending-')

const isChatMessage = (message) =>
  isStored(message) && !message.private && (message.type === 'incoming' || message.type === 'outgoing')

// messageCapabilities says which actions a message offers, and why replying or reacting is off.
// WhatsApp quotes and reacts only to a message it issued an ID for, and takes a reaction only while
// the contact's 24-hour window is open.
export function messageCapabilities(message, conversation) {
  const chat = isChatMessage(message)
  const whatsApp = conversation?.inbox_channel === WHATSAPP_CHANNEL
  const linked = !!message?.wa_linked
  const windowOpen = whatsApp && isWhatsAppWindowOpen(conversation)
  let blockedReason = ''
  if (chat && whatsApp && !linked) {
    blockedReason =
      message.type === 'outgoing' && message.status !== 'failed' && !message.meta?.wa_business_app
        ? 'notLinkedYet'
        : 'notLinked'
  } else if (chat && whatsApp && !windowOpen) {
    blockedReason = 'windowClosed'
  }
  return {
    menu: chat || canCopy(message),
    reply: chat && whatsApp && linked && windowOpen,
    react: chat && whatsApp && linked && windowOpen,
    forward: chat && (hasForwardableText(message) || nonInlineAttachments(message).length > 0),
    copy: canCopy(message),
    download: isStored(message) && nonInlineAttachments(message).length > 0,
    blockedReason
  }
}

export const nonInlineAttachments = (message) =>
  (message?.attachments || []).filter((a) => a.disposition !== 'inline')

// The text kept for a WhatsApp message whose media did not arrive.
const PLACEHOLDER = /^\[(image|video|audio|document|sticker|whatsapp message|unsupported message: [^\]]*)\]$/

function hasForwardableText(message) {
  const text = messagePlainText(message)
  return !!text.trim() && !PLACEHOLDER.test(text.trim())
}

function canCopy(message) {
  return !!message && !message.meta?.deleted_at && !!messagePlainText(message).trim()
}

const BLOCK_TAGS = new Set(['P', 'DIV', 'LI', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TR'])
const MARKS = { STRONG: '*', B: '*', EM: '_', I: '_', S: '~', DEL: '~', STRIKE: '~', CODE: '`' }

// htmlToWhatsAppText writes the editor's HTML the way the message reached WhatsApp: *bold*,
// _italic_, ~strikethrough~, a line per paragraph.
export function htmlToWhatsAppText(html) {
  if (!html) return ''
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const walk = (node) => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent.replace(/\u00a0/g, ' ')
    if (node.nodeType !== Node.ELEMENT_NODE) return ''
    if (node.tagName === 'BR') return '\n'
    if (node.tagName === 'IMG' || node.tagName === 'STYLE' || node.tagName === 'SCRIPT') return ''
    const inner = Array.from(node.childNodes).map(walk).join('')
    const mark = MARKS[node.tagName]
    if (mark && inner.trim()) {
      const lead = inner.match(/^\s*/)[0]
      const trail = inner.match(/\s*$/)[0]
      return `${lead}${mark}${inner.trim()}${mark}${trail}`
    }
    if (node.tagName === 'LI') return `\n• ${inner.trim()}\n`
    if (BLOCK_TAGS.has(node.tagName)) return `\n${inner}\n`
    return inner
  }
  return walk(doc.body)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

// messagePlainText is a message's text as the contact sees it in WhatsApp. The app's notice for something it could
// not show is not one.
export function messagePlainText(message) {
  if (!message || message.meta?.wa_unsupported || message.meta?.wa_media_missing?.notice) return ''
  if (message.content_type === 'text') return message.content || ''
  if (message.content) return htmlToWhatsAppText(message.content)
  return message.text_content || ''
}

// mediaKind names the first file of a message the way a WhatsApp quote does.
export function mediaKind(attachments, hasText) {
  const first = attachments?.[0]
  if (!first) return ''
  const type = (first.content_type || '').toLowerCase()
  if (type === 'image/webp' && !hasText) return 'sticker'
  if (isPicture(first) || type.startsWith('image/')) return 'image'
  if (isVideo(first)) return 'video'
  if (isAudio(first)) return 'audio'
  return 'document'
}

// buildReplyRef keeps the quoted message as it looks now, as the server does on send.
export function buildReplyRef(message) {
  const files = nonInlineAttachments(message)
  let text = messagePlainText(message).trim()
  if (PLACEHOLDER.test(text)) text = ''
  const author = message.author || {}
  const ref = {
    uuid: message.uuid,
    from: message.type === 'incoming' ? PARTICIPANT_CONTACT : PARTICIPANT_AGENT,
    author: `${author.first_name || ''} ${author.last_name || ''}`.trim(),
    user_id: message.type === 'incoming' ? undefined : message.sender_id,
    text: text.length > 300 ? `${text.slice(0, 300).trim()}…` : text
  }
  const missing = message.meta?.wa_media_missing
  const media = mediaKind(files, !!text) || missing?.type
  if (media) ref.media = media
  if (media === 'document') ref.file_name = files[0]?.name || missing?.filename
  return ref
}

// groupReactions orders a message's reactions as WhatsApp's pill does: each emoji once, in the
// order it was first used, with how many participants chose it.
export function groupReactions(reactions = []) {
  const groups = []
  for (const reaction of reactions || []) {
    if (!reaction?.emoji) continue
    let group = groups.find((g) => g.emoji === reaction.emoji)
    if (!group) {
      group = { emoji: reaction.emoji, count: 0, reactions: [] }
      groups.push(group)
    }
    group.count++
    group.reactions.push(reaction)
  }
  return groups
}

// withAgentReaction returns the reactions with the business's own replaced, or taken back when the emoji is empty.
export function withAgentReaction(reactions = [], emoji, user = {}) {
  const others = (reactions || []).filter((r) => r?.from !== PARTICIPANT_AGENT)
  if (!emoji) return others
  return [
    ...others,
    {
      emoji,
      from: PARTICIPANT_AGENT,
      user_id: user.id,
      name: `${user.first_name || ''} ${user.last_name || ''}`.trim(),
      at: new Date().toISOString()
    }
  ]
}

export const agentReaction = (reactions = []) =>
  (reactions || []).find((r) => r?.from === PARTICIPANT_AGENT)?.emoji || ''

// businessName names the business side of a chat for an agent: "you" for their own messages or
// reactions, a colleague by name, and the WhatsApp Business app for what was sent from the phone.
export function businessName({ userID, authorID, author }, labels) {
  if (authorID && String(authorID) === String(userID)) return labels.you
  if (!author || author === 'System') return labels.business
  return author
}
