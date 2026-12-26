import { useRouter } from 'vue-router'
import { useConversationStore } from '@main/stores/conversation'
import { useMediaHubStore } from '@main/stores/mediaHub'
import { useMessageActionsStore } from '@main/stores/messageActions'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'

/**
 * Takes the agent to a message from wherever it is listed: scrolls to it when its conversation is on
 * screen, or opens the conversation there.
 */
export function useMessageNavigation () {
  const router = useRouter()
  const emitter = useEmitter()
  const conversationStore = useConversationStore()
  const mediaHub = useMediaHubStore()
  const messageActions = useMessageActionsStore()

  const onScreen = (uuid) =>
    conversationStore.current?.uuid === uuid && router.currentRoute.value.params.uuid === uuid

  const openConversation = (uuid, query = {}) =>
    router.push({ name: 'inbox-conversation', params: { type: 'all', uuid }, query })

  function goToConversation (uuid) {
    mediaHub.close()
    if (!onScreen(uuid)) openConversation(uuid)
  }

  function goToMessage (conversationUUID, messageUUID) {
    if (!conversationUUID || !messageUUID) return
    mediaHub.close()
    if (onScreen(conversationUUID)) emitter.emit(EMITTER_EVENTS.SCROLL_TO_MESSAGE, { uuid: messageUUID })
    else openConversation(conversationUUID, { scrollTo: messageUUID })
  }

  // The composer shows the quote when it opens; the conversation starts at its end, where one writes.
  function replyTo (conversationUUID, message) {
    if (!conversationUUID || !message) return
    mediaHub.close()
    messageActions.startReply(conversationUUID, message)
    if (!onScreen(conversationUUID)) openConversation(conversationUUID)
  }

  return { goToConversation, goToMessage, replyTo }
}
