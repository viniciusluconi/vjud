import { nextTick, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useDebounceFn, useEventListener } from '@vueuse/core'
import { useConversationStore } from '@main/stores/conversation'
import { MACRO_CONTEXT } from '@main/constants/conversation'
import { getTextFromHTML } from '@shared-ui/utils/string.js'
import { withoutPendingInlineUploads } from '@main/composables/useInlineImageUpload'
import api from '@main/api'

const hasKeys = (obj, keys) => Boolean(obj) && keys.every(key => key in obj)

const validateMacroActions = (actions) => {
  if (!Array.isArray(actions)) return []
  return actions.filter(action =>
    hasKeys(action, ['type', 'value', 'display_value']) &&
    Array.isArray(action.value) &&
    Array.isArray(action.display_value)
  )
}

const validateAttachments = (attachments) => {
  if (!Array.isArray(attachments)) return []
  return attachments.filter(attachment =>
    hasKeys(attachment, ['id', 'size', 'uuid', 'filename', 'content_type'])
  )
}

const isBlank = (html) => !getTextFromHTML(html || '') && !/<img\b/i.test(html || '')

const isDraftEmpty = (draft) =>
  isBlank(draft?.content) &&
  !(draft?.meta?.attachments?.length > 0) &&
  !(draft?.meta?.macro_actions?.length > 0)

const metaSignature = (meta) =>
  JSON.stringify({
    macro_id: meta?.macro_id || 0,
    macro_actions: meta?.macro_actions || [],
    attachments: (meta?.attachments || []).map(a => a.uuid)
  })

const sameDraft = (a, b) => {
  if (isDraftEmpty(a) && isDraftEmpty(b)) return true
  return (a?.content || '') === (b?.content || '') && metaSignature(a?.meta) === metaSignature(b?.meta)
}

// The part of an uploaded file a draft keeps.
const attachmentRecord = (file) => ({
  id: file.id,
  url: file.url,
  size: file.size,
  uuid: file.uuid,
  filename: file.filename,
  content_type: file.content_type,
  disposition: file.disposition
})

// draftOf writes a message as the draft that would bring it back.
export const draftOf = ({ html = '', files = [], macro = null }) => {
  const meta = {}
  if (macro?.id > 0) meta.macro_id = macro.id
  if (macro?.actions?.length > 0) meta.macro_actions = macro.actions
  if (files.length > 0) meta.attachments = files.map(attachmentRecord)
  return { content: html, meta }
}

// joinDrafts puts one draft after another. Both macros' actions stay; for the same kind of action, the later one counts.
export const joinDrafts = (first, second) => {
  if (isDraftEmpty(first)) return second || draftOf({})
  if (isDraftEmpty(second)) return first
  const actions = [...(first.meta?.macro_actions || []), ...(second.meta?.macro_actions || [])]
  return draftOf({
    html: isBlank(first.content)
      ? second.content
      : isBlank(second.content)
        ? first.content
        : `${first.content}${second.content}`,
    files: [...(first.meta?.attachments || []), ...(second.meta?.attachments || [])],
    macro: {
      id: second.meta?.macro_id || first.meta?.macro_id,
      actions: [...new Map(actions.map(action => [action.type, action])).values()]
    }
  })
}

// Every server write waits for the one before it, whichever composer asked: a delete can never land before an
// earlier save and bring the draft back.
let syncChain = Promise.resolve()
const queueSync = (fn) => {
  syncChain = syncChain.then(fn, fn)
}

// Update the store synchronously; server sync runs in the background, never awaited.
const storeDraft = (conversationStore, uuid, type, draft) => {
  if (sameDraft(draft, conversationStore.getDraft(uuid, type))) return
  if (isDraftEmpty(draft)) {
    conversationStore.removeDraft(uuid, type)
    queueSync(() => api.deleteDraft(uuid, type).catch(() => {}))
  } else {
    conversationStore.setDraft(uuid, type, draft)
    queueSync(() => api.saveDraft(uuid, type, draft).catch(() => {}))
  }
}

// The composer on screen: what comes back to the conversation and type it shows goes into it, not under it.
let composer = null

/**
 * Returns something unsent to where it was written: before what was typed there since, or after it.
 * @returns {boolean} whether that place is on screen
 */
export const returnToDraft = (uuid, type, draft, { after = false } = {}) => {
  const join = (current) => (after ? joinDrafts(current, draft) : joinDrafts(draft, current))
  if (composer?.shows(uuid, type)) {
    composer.change(join)
    return true
  }
  const conversationStore = useConversationStore()
  storeDraft(conversationStore, uuid, type, join(conversationStore.getDraft(uuid, type)))
  return false
}

// forgetSentDraft deletes the server's copy of a message that went out, unless another draft took its place.
export const forgetSentDraft = (uuid, type) => {
  if (useConversationStore().getDraft(uuid, type)) return
  queueSync(() => api.deleteDraft(uuid, type).catch(() => {}))
}

/**
 * Keeps what is in the composer as the draft of the conversation and message type it shows.
 *
 * @param {import('vue').Ref<string|null>} conversationUUID
 * @param {import('vue').Ref<string>} messageType
 * @param {{ mediaFiles: import('vue').Ref<object[]>, setMediaFiles: Function }} uploads the composer's uploaded files
 */
export function useDraftManager (conversationUUID, messageType, { mediaFiles, setMediaFiles }) {
  const conversationStore = useConversationStore()
  const htmlContent = ref('')
  const textContent = ref('')
  const isLoading = ref(false)

  // The conversation and type whose draft is in the editor, null while it opens or switches: the editor is empty
  // for a moment then, and must not clobber a stored draft.
  const loaded = shallowRef(null)
  const holds = (uuid, type) => loaded.value?.uuid === uuid && loaded.value?.type === type
  const holdsCurrent = () => holds(conversationUUID.value, messageType.value)

  // A picture still going up is left out: nothing puts it in its place once the composer shows another draft.
  const buildDraft = () =>
    draftOf({
      html: withoutPendingInlineUploads(htmlContent.value),
      files: mediaFiles.value,
      macro: conversationStore.getMacro(MACRO_CONTEXT.REPLY)
    })

  const applyDraft = (draft) => {
    const html = draft?.content || ''
    // The editor answers new content with its text; unchanged, the text it gave still stands.
    if (html !== htmlContent.value) {
      htmlContent.value = html
      textContent.value = ''
    }
    setMediaFiles(validateAttachments(draft?.meta?.attachments))
    // Reset first, so a draft never inherits the previous conversation's macro.
    conversationStore.resetMacro(MACRO_CONTEXT.REPLY)
    const macroID = Number(draft?.meta?.macro_id)
    const actions = validateMacroActions(draft?.meta?.macro_actions)
    if (macroID > 0) conversationStore.setMacro({ id: macroID, actions }, MACRO_CONTEXT.REPLY)
    else if (actions.length > 0) conversationStore.setMacroActions(actions, MACRO_CONTEXT.REPLY)
  }

  const load = async (uuid, type) => {
    isLoading.value = true
    loaded.value = null
    // Prefetch may still be in flight on a fresh page load; reading the store now would apply an empty draft.
    const before = htmlContent.value
    await conversationStore.draftsReady
    // If the user typed while drafts were still loading, keep their input instead of clobbering it.
    if (htmlContent.value === before) {
      applyDraft(conversationStore.getDraft(uuid, type))
    }
    loaded.value = { uuid, type }
    isLoading.value = false
  }

  const save = (uuid, type) => storeDraft(conversationStore, uuid, type, buildDraft())

  const debouncedSave = useDebounceFn(() => {
    if (holdsCurrent()) save(conversationUUID.value, messageType.value)
  }, 500)

  // Empties the composer for the next message. The server keeps its copy until forgetSentDraft: a page closed
  // while the message is on its way opens with it again.
  const takeDraft = () => {
    conversationStore.removeDraft(conversationUUID.value, messageType.value)
    applyDraft(null)
  }

  const self = {
    shows: holds,
    change: (update) => applyDraft(update(buildDraft()))
  }
  composer = self
  onScopeDispose(() => {
    if (composer === self) composer = null
    // What was typed in the last moments, which the pending save would no longer find.
    if (loaded.value) save(loaded.value.uuid, loaded.value.type)
    loaded.value = null
  })

  watch(
    [htmlContent, textContent, () => conversationStore.macros[MACRO_CONTEXT.REPLY], mediaFiles],
    () => {
      if (!isLoading.value && holdsCurrent()) debouncedSave()
    },
    { deep: true }
  )

  // Serialize switches: a rapid A->B->A must not interleave save and load.
  let chain = Promise.resolve()
  watch(
    [conversationUUID, messageType],
    ([uuid, type], oldVals) => {
      const [prevUuid, prevType] = oldVals || []
      chain = chain.then(async () => {
        if (prevUuid && holds(prevUuid, prevType)) save(prevUuid, prevType)
        if (uuid) await load(uuid, type)
        else {
          loaded.value = null
          applyDraft(null)
        }
      }).catch(() => {})
    },
    { immediate: true }
  )

  // Resolves once the composer holds the draft of the conversation and type just switched to.
  const draftOpened = async () => {
    await nextTick()
    await chain
  }

  useEventListener(document, 'visibilitychange', () => {
    if (document.visibilityState === 'hidden' && conversationUUID.value && holdsCurrent()) {
      save(conversationUUID.value, messageType.value)
    }
  })

  return {
    htmlContent,
    textContent,
    isLoading,
    takeDraft,
    draftOpened
  }
}
