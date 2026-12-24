// A whole phone number typed in the chat list's search box can be written to from there, as in the
// "new conversation" panel: the contacts who have it, or the number itself when nobody here does.
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { defaultCountryCode } from '@shared-ui/utils/phone.js'
import { permissions as perms } from '@main/constants/permissions.js'
import { useConversationStore } from '@main/stores/conversation'
import { useInboxStore } from '@main/stores/inbox'
import { useUserStore } from '@main/stores/user'
import api from '@main/api'
import { parseTypedNumber } from './newChat.js'
import { fetchLinkedInboxes, useNewWhatsAppChat } from './useNewWhatsAppChat.js'
import { useStartChat } from './useStartChat.js'

const DEBOUNCE_MS = 200
const MAX_CONTACTS = 5

// term: a ref with what was typed.
export function useTypedNumberChat (term) {
  const userStore = useUserStore()
  const inboxStore = useInboxStore()
  const conversationStore = useConversationStore()
  const { inboxes, inboxId, setInboxes } = useNewWhatsAppChat()
  const { startWithContact, startWithNumber } = useStartChat()

  const contacts = shallowRef([])
  const newNumber = shallowRef(null)
  const loading = ref(false)
  const busy = ref(false)
  let sequence = 0
  let timer = null

  const typed = computed(() =>
    userStore.can(perms.CONTACTS_READ) ? parseTypedNumber(term.value, defaultCountryCode()) : null
  )
  // The message leaves from the inbox the list is filtered by, when its phone is connected.
  const inbox = computed(() => {
    const byId = (id) => inboxes.value.find((item) => item.id === id)
    return byId(Number(conversationStore.conversations.inbox?.id)) || byId(inboxId.value) || null
  })
  const hasResults = computed(() => contacts.value.length > 0 || !!newNumber.value)

  const search = async (number, current) => {
    try {
      await inboxStore.fetchInboxes()
      const linked = await fetchLinkedInboxes(inboxStore.inboxes)
      if (current !== sequence || !linked.length) return
      setInboxes(linked)
      const { results } = (
        await api.getWhatsAppContacts({ query: number.number, page: 1, page_size: MAX_CONTACTS })
      ).data.data
      if (current !== sequence) return
      contacts.value = results
      if (!results.length && userStore.can(perms.CONTACTS_WRITE)) newNumber.value = number
    } catch {
      // Without an answer there is nothing to offer; the list's own search goes on.
    } finally {
      if (current === sequence) loading.value = false
    }
  }

  // Watches the number, not the text: a space or a dash more does not search again.
  watch(
    () => typed.value?.number,
    () => {
      const current = ++sequence
      clearTimeout(timer)
      contacts.value = []
      newNumber.value = null
      loading.value = !!typed.value
      if (typed.value) timer = setTimeout(search, DEBOUNCE_MS, typed.value, current)
    },
    { immediate: true }
  )
  onScopeDispose(() => {
    sequence++
    clearTimeout(timer)
  })

  // Resolves to whether a chat opened.
  const run = async (start) => {
    if (busy.value || !inbox.value) return false
    busy.value = true
    try {
      return await start(inbox.value.id)
    } finally {
      busy.value = false
    }
  }
  const pickContact = (contact) => run((id) => startWithContact(contact, id))
  const pickNumber = () => run((id) => startWithNumber(newNumber.value, id))

  return { contacts, newNumber, inboxes, inbox, loading, busy, hasResults, pickContact, pickNumber }
}
