import { nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { downloadUrl } from '@shared-ui/utils/file'
import { isPicture, isVideo } from '@main/features/conversation/message/attachment/attachmentKinds'
import { documentViewerKind } from '@main/features/conversation/message/attachment/documentKinds'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { useConversationStore } from '@main/stores/conversation'
import { useDocumentViewerStore } from '@main/stores/documentViewer'
import { useSharedMediaStore } from '@main/stores/sharedMedia'
import { useUserStore } from '@main/stores/user'

const download = (attachment) => {
  const link = document.createElement('a')
  link.href = downloadUrl(attachment.url)
  link.download = attachment.name || ''
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
}

/**
 * Opens a file from the contact panel as its message does: a picture in the photo viewer with the
 * conversation's other pictures, a video in the player, a PDF or Word file in the document viewer,
 * and any other file downloads. A panel shown as a drawer closes first, as the viewers cover it.
 * @param {{ drawer: import('vue').Ref<boolean> }} options
 */
export function useSharedFileOpener ({ drawer }) {
  const { t } = useI18n()
  const emitter = useEmitter()
  const conversationStore = useConversationStore()
  const documentViewer = useDocumentViewerStore()
  const sharedMedia = useSharedMediaStore()
  const userStore = useUserStore()

  const senderName = (file) =>
    file.type === 'outgoing' && file.sender_id === userStore.userID
      ? t('globals.terms.you')
      : file.sender_name

  // The contact's photo for what they sent; an agent's initials for the rest.
  const senderAvatar = (file) => {
    const words = (file.sender_name || '').trim().split(/\s+/).filter(Boolean)
    const avatarInitials = words
      .slice(0, 2)
      .map((word) => word[0])
      .join('')
      .toUpperCase()
    const avatarUrl = file.type === 'incoming' ? conversationStore.current?.contact?.avatar_url || '' : ''
    return { avatarUrl, avatarInitials }
  }

  // The message as the thread has it, or enough of it for the viewer's header and "Go to message".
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

  const show = (file) => {
    const attachment = file.attachment
    if (isPicture(attachment)) {
      const pictures = sharedMedia.media.filter((item) => isPicture(item.attachment))
      const index = pictures.findIndex((item) => item.attachment.uuid === attachment.uuid)
      sharedMedia.showPictures(
        pictures.map((item) => item.attachment),
        Math.max(index, 0)
      )
    } else if (isVideo(attachment)) {
      sharedMedia.showVideo(attachment.url)
    } else {
      documentViewer.open({
        attachment,
        message: messageFor(file),
        conversationUUID: conversationStore.current?.uuid || '',
        senderName: senderName(file),
        ...senderAvatar(file)
      })
    }
  }

  const open = async (file) => {
    const attachment = file?.attachment
    if (!attachment?.url) return
    if (!isPicture(attachment) && !isVideo(attachment) && !documentViewerKind(attachment)) {
      download(attachment)
      return
    }
    if (drawer.value) {
      emitter.emit(EMITTER_EVENTS.CONVERSATION_SIDEBAR_TOGGLE)
      await nextTick()
    }
    show(file)
  }

  const goToMessage = async (uuid) => {
    if (drawer.value) {
      emitter.emit(EMITTER_EVENTS.CONVERSATION_SIDEBAR_TOGGLE)
      await nextTick()
    }
    emitter.emit(EMITTER_EVENTS.SCROLL_TO_MESSAGE, { uuid })
  }

  return { open, goToMessage, senderName }
}
