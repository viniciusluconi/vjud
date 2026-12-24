// What WhatsApp Web's media viewer pages through: every photo and video of the conversation, oldest
// first, each with the message it came in and who sent it. Stickers, private notes and deleted
// messages are left out, as the contact panel's "Media" leaves them out.
import { isPicture, isVideo } from '@main/features/conversation/message/attachment/attachmentKinds.js'

const typeOf = (attachment) => (attachment?.content_type || '').toLowerCase()

// A sticker is a WebP picture; WhatsApp does not page through them.
export const isGalleryMedia = (attachment) =>
  !!attachment?.url &&
  ((isPicture(attachment) && !typeOf(attachment).startsWith('image/webp')) || isVideo(attachment))

const isChatMessage = (message) =>
  !!message &&
  !message.private &&
  (message.type === 'incoming' || message.type === 'outgoing') &&
  !message.meta?.deleted_at

export const mediaKey = (attachment) => attachment?.uuid || attachment?.url || ''

/**
 * One page of the viewer.
 * @param {{ attachment: object, message?: object, createdAt?: string, senderName?: string,
 *   avatarUrl?: string, avatarName?: string, conversationUUID?: string, capabilities?: object }} entry
 *   conversationUUID and capabilities are for a list of several conversations: where the message is
 *   and what it takes
 */
export function mediaEntry ({
  attachment, message = null, createdAt, senderName = '', avatarUrl = '', avatarName = '', conversationUUID = '', capabilities = null
}) {
  return {
    key: mediaKey(attachment),
    attachment,
    video: isVideo(attachment),
    message,
    createdAt: createdAt || message?.created_at || '',
    senderName,
    avatarUrl,
    avatarName,
    conversationUUID,
    capabilities
  }
}

// The photos and videos a message shows in the thread.
export function messageMedia (message) {
  if (!isChatMessage(message)) return []
  return (message.attachments || []).filter((a) => a.disposition !== 'inline' && isGalleryMedia(a))
}

/**
 * Joins lists of entries into one, each file once (the first list wins), oldest first.
 * @param {...Array<object>} lists
 */
export function mergeGallery (...lists) {
  const seen = new Set()
  const merged = []
  for (const list of lists) {
    for (const entry of list || []) {
      if (!entry.key || seen.has(entry.key)) continue
      seen.add(entry.key)
      merged.push(entry)
    }
  }
  const time = (entry) => {
    const value = Date.parse(entry.createdAt)
    return Number.isNaN(value) ? 0 : value
  }
  // Array.prototype.sort is stable, so the files of one message keep their order.
  return merged.sort((a, b) => time(a) - time(b))
}
