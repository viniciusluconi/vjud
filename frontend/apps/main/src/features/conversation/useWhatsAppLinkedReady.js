// Whether an inbox's WhatsApp number sends outside the 24-hour window through a linked
// device of its WhatsApp Business app. Answers are shared and kept for a minute.
import { ref, watch, unref } from 'vue'
import api from '@main/api'

const TTL_MS = 60_000
const cache = new Map()

async function fetchReady(inboxId) {
  const hit = cache.get(inboxId)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.promise
  const promise = api
    .getWhatsAppLinkedReady(inboxId)
    .then((resp) => !!resp.data?.data?.ready)
    .catch(() => false)
  cache.set(inboxId, { at: Date.now(), promise })
  return promise
}

export function useWhatsAppLinkedReady(inboxIdSource) {
  const ready = ref(false)
  watch(
    () => unref(typeof inboxIdSource === 'function' ? inboxIdSource() : inboxIdSource),
    async (inboxId) => {
      ready.value = false
      if (!inboxId) return
      const value = await fetchReady(inboxId)
      const current = unref(typeof inboxIdSource === 'function' ? inboxIdSource() : inboxIdSource)
      if (current === inboxId) ready.value = value
    },
    { immediate: true }
  )
  return ready
}

// Lets a check right before a send see the latest answer.
export const whatsAppLinkedReady = (inboxId) => (inboxId ? fetchReady(inboxId) : Promise.resolve(false))

export const resetWhatsAppLinkedReady = () => cache.clear()
