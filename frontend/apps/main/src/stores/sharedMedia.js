import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import api from '@main/api'
import { splitSharedFiles } from '@main/features/conversation/sidebar/sharedMedia'

// The files and links shared in the open conversation, for the contact panel's "Media, links and
// docs": the server lists the whole conversation, not only the messages loaded in the thread.
export const useSharedMediaStore = defineStore('sharedMedia', () => {
  const conversationUUID = ref('')
  const files = ref([])
  const links = ref([])
  const loading = ref(false)
  const failed = ref(false)
  let request = 0

  const split = computed(() => splitSharedFiles(files.value))
  const media = computed(() => split.value.media)
  const docs = computed(() => split.value.docs)
  const total = computed(() => media.value.length + docs.value.length + links.value.length)

  /**
   * Loads the conversation's files and links. Another conversation starts empty; the same one keeps
   * what it shows until the new list arrives.
   * @param {string} uuid
   */
  async function load (uuid) {
    if (!uuid) return
    const id = ++request
    if (uuid !== conversationUUID.value) {
      conversationUUID.value = uuid
      files.value = []
      links.value = []
    }
    loading.value = true
    failed.value = false
    try {
      const resp = await api.getConversationSharedMedia(uuid)
      if (id !== request) return
      files.value = resp.data.data?.files || []
      links.value = resp.data.data?.links || []
    } catch {
      if (id !== request) return
      failed.value = true
    } finally {
      if (id === request) loading.value = false
    }
  }

  return {
    conversationUUID,
    files,
    links,
    media,
    docs,
    total,
    loading,
    failed,
    load
  }
})
