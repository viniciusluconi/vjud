import { defineStore } from 'pinia'
import { reactive, ref } from 'vue'
import api from '@main/api'
import { useConversationStore } from '@main/stores/conversation'
import { useUserStore } from '@main/stores/user'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { buildReplyRef, withAgentReaction } from '@main/features/conversation/message/messageActions.js'

// The message actions WhatsApp offers on a bubble: reply quoting it, react, forward.
export const useMessageActionsStore = defineStore('messageActions', () => {
  const conversationStore = useConversationStore()
  const userStore = useUserStore()
  const emitter = useEmitter()

  // The message the composer quotes, per conversation, so switching chats keeps each reply.
  const replyTo = reactive({})
  // The message being forwarded, with the conversation it is in.
  const forwarding = ref(null)

  function startReply (conversationUUID, message) {
    replyTo[conversationUUID] = buildReplyRef(message)
    emitter.emit(EMITTER_EVENTS.REPLY_BOX_FOCUS)
  }

  function cancelReply (conversationUUID) {
    delete replyTo[conversationUUID]
  }

  // restoreReply puts a quote back after its reply failed to send.
  function restoreReply (conversationUUID, ref) {
    if (ref && !replyTo[conversationUUID]) replyTo[conversationUUID] = ref
  }

  const getReplyTo = (conversationUUID) => replyTo[conversationUUID] || null

  function startForward (conversationUUID, message) {
    forwarding.value = { conversationUUID, message }
  }

  function closeForward () {
    forwarding.value = null
  }

  // react shows the reaction at once and takes it back if WhatsApp refuses it. An empty emoji removes the business's reaction.
  async function react (conversationUUID, message, emoji) {
    const before = message.meta || {}
    const user = { id: userStore.userID, first_name: userStore.firstName, last_name: userStore.lastName }
    const apply = (meta) =>
      conversationStore.mergeMessageUpdate({ conversation_uuid: conversationUUID, uuid: message.uuid, meta })
    apply({ ...before, reactions: withAgentReaction(before.reactions, emoji, user) })
    try {
      await api.reactToMessage(conversationUUID, message.uuid, emoji)
    } catch (error) {
      apply(before)
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: handleHTTPError(error).message
      })
    }
  }

  return {
    replyTo,
    forwarding,
    startReply,
    cancelReply,
    restoreReply,
    getReplyTo,
    startForward,
    closeForward,
    react
  }
})
