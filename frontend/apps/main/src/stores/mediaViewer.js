import { defineStore } from 'pinia'
import { ref } from 'vue'

// The photos and videos open in the full-screen media viewer: the whole conversation's media, as
// WhatsApp Web shows it, and the one on screen.
export const useMediaViewerStore = defineStore('mediaViewer', () => {
  const items = ref([])
  const index = ref(0)
  const conversationUUID = ref('')

  /**
   * @param {Array<object>} entries gallery entries, oldest first (see mediaGallery.js)
   * @param {number} start the entry to show first
   * @param {string} uuid the conversation the media belongs to
   */
  function open (entries, start = 0, uuid = '') {
    if (!entries?.length) return
    items.value = entries
    index.value = Math.min(Math.max(start, 0), entries.length - 1)
    conversationUUID.value = uuid
  }

  function show (next) {
    if (next >= 0 && next < items.value.length) index.value = next
  }

  function close () {
    items.value = []
    index.value = 0
    conversationUUID.value = ''
  }

  return { items, index, conversationUUID, open, show, close }
})
