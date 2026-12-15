import { useI18n } from 'vue-i18n'
import { getInitials } from '@shared-ui/utils/string.js'
import { useConversationStore } from '@main/stores/conversation'
import { useMediaViewerStore } from '@main/stores/mediaViewer'
import { useSharedMediaStore } from '@main/stores/sharedMedia'
import { useUserStore } from '@main/stores/user'
import { mediaEntry, mediaKey, mergeGallery, messageMedia } from './mediaGallery'

/**
 * Opens a photo or video in the media viewer with the rest of the conversation's media around it:
 * the messages loaded in the thread and, when the contact panel listed them, the older ones too.
 */
export function useMediaGallery () {
  const { t } = useI18n()
  const conversationStore = useConversationStore()
  const sharedMedia = useSharedMediaStore()
  const userStore = useUserStore()
  const viewer = useMediaViewerStore()

  // The agent's own messages are "You", as WhatsApp names them.
  const nameFor = (type, senderID, name) =>
    type === 'outgoing' && String(senderID) === String(userStore.userID) ? t('globals.terms.you') : name

  // The contact's photo for what they sent; the agent's photo or initials for the rest.
  const contactAvatar = (type) => (type === 'incoming' ? conversationStore.current?.contact?.avatar_url || '' : '')

  const senderOfMessage = (message) => {
    const author = message?.author || {}
    const name = [author.first_name, author.last_name].filter(Boolean).join(' ')
    return {
      senderName: nameFor(message?.type, message?.sender_id, name),
      avatarUrl: author.avatar_url || contactAvatar(message?.type),
      avatarInitials: getInitials(author.first_name || '', author.last_name || '')
    }
  }

  const senderOfFile = (file) => {
    const words = (file.sender_name || '').trim().split(/\s+/).filter(Boolean)
    return {
      senderName: nameFor(file.type, file.sender_id, file.sender_name || ''),
      avatarUrl: contactAvatar(file.type),
      avatarInitials: words
        .slice(0, 2)
        .map((word) => word[0])
        .join('')
        .toUpperCase()
    }
  }

  // The message as the thread has it, or enough of it for the viewers' header and actions.
  const messageFor = (file) =>
    conversationStore.conversationMessages.find((message) => message.uuid === file.message_uuid) || {
      uuid: file.message_uuid,
      created_at: file.created_at,
      type: file.type,
      sender_id: file.sender_id,
      private: false,
      content: '',
      text_content: '',
      content_type: 'text',
      attachments: [file.attachment],
      meta: {}
    }

  const threadEntries = () =>
    conversationStore.conversationMessages.flatMap((message) =>
      messageMedia(message).map((attachment) =>
        mediaEntry({ attachment, message, ...senderOfMessage(message) })
      )
    )

  const panelEntries = () => {
    if (sharedMedia.conversationUUID !== conversationStore.current?.uuid) return []
    return sharedMedia.media.map((file) =>
      mediaEntry({
        attachment: file.attachment,
        message: messageFor(file),
        createdAt: file.created_at,
        ...senderOfFile(file)
      })
    )
  }

  /**
   * @param {object} attachment the photo or video to show
   * @param {Array<object>} fallback entries to page through when the file is not in the
   *   conversation's media (a private note's picture, a sticker)
   */
  const openAttachment = (attachment, fallback = []) => {
    const uuid = conversationStore.current?.uuid || ''
    const key = mediaKey(attachment)
    const gallery = mergeGallery(threadEntries(), panelEntries())
    const index = gallery.findIndex((entry) => entry.key === key)
    if (index >= 0) {
      viewer.open(gallery, index, uuid)
      return
    }
    const own = fallback.length ? fallback : [mediaEntry({ attachment })]
    viewer.open(own, Math.max(own.findIndex((entry) => entry.key === key), 0), uuid)
  }

  return { openAttachment, senderOfMessage, senderOfFile, messageFor }
}
