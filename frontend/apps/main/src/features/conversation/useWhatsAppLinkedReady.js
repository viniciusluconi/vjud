// Whether an inbox's WhatsApp number sends outside the 24-hour window through a linked
// device of its WhatsApp Business app, and if not, why. The server blocks the device
// while the number shows signs of a restriction. Answers are shared and kept briefly.
import { computed, ref, watch, unref } from 'vue'
import api from '@main/api'

const TTL_MS = 30_000
const cache = new Map()

const UNLINKED = { ready: false, allowed: false, code: 'unlinked', auto_resume: true }

async function fetchStatus(inboxId) {
  const hit = cache.get(inboxId)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.promise
  const promise = api
    .getWhatsAppLinkedReady(inboxId)
    .then((resp) => {
      const data = resp.data?.data || {}
      return { ...UNLINKED, ...data, ready: !!data.ready }
    })
    .catch(() => UNLINKED)
  cache.set(inboxId, { at: Date.now(), promise })
  return promise
}

const resolveId = (source) => unref(typeof source === 'function' ? source() : source)

// The linked device's status for the inbox: { ready, code, kind, detail, until, auto_resume }.
export function useWhatsAppLinkedStatus(inboxIdSource) {
  const status = ref(UNLINKED)
  watch(
    () => resolveId(inboxIdSource),
    async (inboxId) => {
      status.value = UNLINKED
      if (!inboxId) return
      const value = await fetchStatus(inboxId)
      if (resolveId(inboxIdSource) === inboxId) status.value = value
    },
    { immediate: true }
  )
  return status
}

export function useWhatsAppLinkedReady(inboxIdSource) {
  const status = useWhatsAppLinkedStatus(inboxIdSource)
  return computed(() => status.value.ready)
}

// Lets a check right before a send see the latest answer.
export const whatsAppLinkedStatus = (inboxId) =>
  inboxId ? fetchStatus(inboxId) : Promise.resolve(UNLINKED)

export const whatsAppLinkedReady = (inboxId) =>
  whatsAppLinkedStatus(inboxId).then((status) => status.ready)

export const resetWhatsAppLinkedReady = () => cache.clear()
