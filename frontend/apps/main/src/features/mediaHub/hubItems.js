// What the "Media" screen lists, in the shapes the viewers and the message actions take.
import { mediaEntry, mediaKey } from '@main/features/conversation/media/mediaGallery'
import { fileExtension } from '@main/features/conversation/message/attachment/attachmentKinds'

export const itemKey = (item) => mediaKey(item.attachment) || `${item.message_uuid} ${item.url}`

/** The message of an item, with what the list knows of it. */
export const messageOf = (item) => ({
  uuid: item.message_uuid,
  created_at: item.created_at,
  type: item.type,
  sender_id: item.sender_id,
  author: { first_name: item.sender_name, last_name: '', avatar_url: item.sender_avatar_url },
  private: false,
  content: item.text || '',
  text_content: item.text || '',
  content_type: 'text',
  attachments: item.attachment ? [item.attachment] : [],
  meta: { reactions: item.reactions || [] }
})

/** WhatsApp takes a reaction whenever it takes a reply; anything can be forwarded. */
export const capabilitiesOf = (item, canWrite) => {
  const takesReply = canWrite && !!item.can_reply
  return { reply: takesReply, react: takesReply, forward: canWrite }
}

/** @param {{ senderName: string, canWrite: boolean }} options */
export const entryOf = (item, { senderName, canWrite }) =>
  mediaEntry({
    attachment: item.attachment,
    message: messageOf(item),
    senderName,
    avatarUrl: item.sender_avatar_url,
    avatarName: item.sender_name,
    conversationUUID: item.conversation_uuid,
    capabilities: capabilitiesOf(item, canWrite)
  })

// The light surface WhatsApp puts behind a document's icon, by kind.
const TILE_COLORS = [
  [['pdf'], 'bg-[#D10335]/10'],
  [['doc', 'docx', 'odt', 'rtf', 'txt'], 'bg-[#007BFC]/10'],
  [['xls', 'xlsx', 'ods', 'csv'], 'bg-[#1DAA61]/[0.15]'],
  [['ppt', 'pptx', 'odp', 'key'], 'bg-[#FA6533]/10']
]
export const tileColor = (file) =>
  TILE_COLORS.find(([extensions]) => extensions.includes(fileExtension(file?.name)))?.[1] || 'bg-foreground/[0.05]'

/** An address as a title: without the protocol and the last slash. */
export const linkTitle = (url) => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')

/** copyPicture puts a picture on the clipboard, always as PNG: browsers take no other kind. */
export async function copyPicture (url) {
  const png = fetch(url)
    .then((response) => (response.ok ? response.blob() : Promise.reject(new Error(response.statusText))))
    .then(async (blob) => {
      const bitmap = await createImageBitmap(blob)
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      canvas.getContext('2d').drawImage(bitmap, 0, 0)
      return new Promise((resolve, reject) =>
        canvas.toBlob((result) => (result ? resolve(result) : reject(new Error('empty picture'))), 'image/png')
      )
    })
  // Given as a promise, so Safari still sees the click that asked for it.
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
}

export const canCopyPictures = () => typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write
