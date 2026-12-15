import { nextTick } from 'vue'
import { downloadUrl } from '@shared-ui/utils/file'
import { isPicture, isVideo } from '@main/features/conversation/message/attachment/attachmentKinds'
import { documentViewerKind } from '@main/features/conversation/message/attachment/documentKinds'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { useConversationStore } from '@main/stores/conversation'
import { useDocumentViewerStore } from '@main/stores/documentViewer'
import { useMediaGallery } from '@main/features/conversation/media/useMediaGallery'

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
 * Opens a file from the contact panel as its message does: a photo or video in the media viewer with
 * the conversation's others, a PDF or Word file in the document viewer,
 * and any other file downloads. A panel shown as a drawer closes first, as the viewers cover it.
 * @param {{ drawer: import('vue').Ref<boolean> }} options
 */
export function useSharedFileOpener ({ drawer }) {
  const emitter = useEmitter()
  const conversationStore = useConversationStore()
  const documentViewer = useDocumentViewerStore()
  const gallery = useMediaGallery()

  const senderName = (file) => gallery.senderOfFile(file).senderName

  const show = (file) => {
    const attachment = file.attachment
    if (isPicture(attachment) || isVideo(attachment)) {
      gallery.openAttachment(attachment)
    } else {
      documentViewer.open({
        attachment,
        message: gallery.messageFor(file),
        conversationUUID: conversationStore.current?.uuid || '',
        ...gallery.senderOfFile(file)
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
