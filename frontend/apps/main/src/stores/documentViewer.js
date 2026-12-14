import { defineStore } from 'pinia'
import { ref } from 'vue'

// The document open in the full-screen viewer, with the message it came in and who sent it.
export const useDocumentViewerStore = defineStore('documentViewer', () => {
  const current = ref(null)

  /**
   * @param {{ attachment: object, message: object, conversationUUID: string,
   *   senderName: string, avatarUrl?: string, avatarInitials?: string }} document
   */
  function open (document) {
    current.value = document
  }

  function close () {
    current.value = null
  }

  return { current, open, close }
})
