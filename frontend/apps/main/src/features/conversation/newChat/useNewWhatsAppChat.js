// The WhatsApp-style way to start a conversation, used when an inbox's number has its WhatsApp
// app connected by QR code. The panel (over the chat list) picks who to write to; the draft is the
// empty chat that opens beside it. The conversation itself is created by the first message.
import { ref, shallowRef } from 'vue'
import { whatsAppLinkedStatus } from '../useWhatsAppLinkedReady.js'
import { isLinkedBlocked } from '../whatsappLinkedBlock.js'

const panelOpen = ref(false)
// WhatsApp inboxes with a connected phone: { id, name, status }.
const inboxes = shallowRef([])
const inboxId = ref(null)
// Who to write to: { inboxId, contact } or { inboxId, phone_number, country, first_name, last_name }.
const draft = shallowRef(null)
const draftText = ref('')

// The WhatsApp inboxes whose number is connected by QR code, working or temporarily blocked.
export async function fetchLinkedInboxes (all) {
  const whatsapp = all.filter((inbox) => inbox.channel === 'whatsapp' && inbox.enabled !== false)
  const found = await Promise.all(
    whatsapp.map(async ({ id, name }) => ({ id, name, status: await whatsAppLinkedStatus(id) }))
  )
  return found.filter(({ status }) => status.ready || isLinkedBlocked(status))
}

export function useNewWhatsAppChat () {
  const setInboxes = (list) => {
    inboxes.value = list
    if (!list.some(({ id }) => id === inboxId.value)) {
      inboxId.value = (list.find(({ status }) => status.ready) || list[0])?.id ?? null
    }
  }
  const openPanel = () => {
    panelOpen.value = true
  }
  const closePanel = () => {
    panelOpen.value = false
  }
  const startDraft = (target) => {
    draft.value = target
    draftText.value = ''
  }
  const clearDraft = () => {
    draft.value = null
    draftText.value = ''
  }
  return {
    panelOpen,
    inboxes,
    inboxId,
    draft,
    draftText,
    setInboxes,
    openPanel,
    closePanel,
    startDraft,
    clearDraft
  }
}
