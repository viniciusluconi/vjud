import { defineStore } from 'pinia'
import api from '@main/api'
import { getI18n } from '@main/i18n'
import { useConversationStore } from '@main/stores/conversation'
import { useMessageActionsStore } from '@main/stores/messageActions'
import { useNotificationStore } from '@main/stores/notification'
import { useUserStore } from '@main/stores/user'
import { useEmitter } from '@main/composables/useEmitter'
import { draftOf, forgetSentDraft, joinDrafts, returnToDraft } from '@main/composables/useDraftManager'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { UserTypeAgent } from '@main/constants/user'
import { fileKey } from '@main/features/conversation/mediaItems'
import { mentionsIn, messageParts } from '@main/features/conversation/outgoingMessage'
import { WHATSAPP_CHANNEL, isWhatsAppWindowOpen } from '@main/features/conversation/whatsappTemplate'
import { whatsAppLinkedStatus } from '@main/features/conversation/useWhatsAppLinkedReady.js'
import { isLinkedBlocked, linkedBlockLines } from '@main/features/conversation/whatsappLinkedBlock.js'
import { formatMessageTimestamp } from '@shared-ui/utils/datetime.js'
import { handleHTTPError } from '@shared-ui/utils/http.js'

// The viewer may still be showing a picture from this computer when the server's copy takes its place.
const PREVIEW_LIFE_MS = 60_000

// A message that cannot go as it is, with what to tell the agent: nothing when a notice already did.
class Refused extends Error {}

/**
 * The messages on their way out.
 *
 * A message belongs to the conversation it was written in, whichever one is open when it goes. Each conversation sends
 * its own one at a time, in the order they were written, so the agent goes on writing meanwhile. When one fails, it and
 * the ones behind it go back to where they were written: the composer, if it still shows that conversation, or its draft.
 */
export const useOutboxStore = defineStore('outbox', () => {
  const conversationStore = useConversationStore()
  const messageActions = useMessageActionsStore()
  const notificationStore = useNotificationStore()
  const userStore = useUserStore()
  const emitter = useEmitter()
  const t = (...args) => getI18n().global.t(...args)

  // The messages each conversation still has to send, by conversation and type. The first is being sent.
  const queues = new Map()

  const toastError = (description, action) => {
    if (description) emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { variant: 'destructive', description, action })
  }

  const contactName = ({ contact }) => [contact?.first_name, contact?.last_name].filter(Boolean).join(' ')

  // Closing the page now would leave a message halfway.
  const askBeforeLeaving = (event) => {
    event.preventDefault()
    event.returnValue = ''
  }

  // What the bubble shows of a file: from this computer while it can, so it is there at once.
  const previewOf = (entry) => {
    if (entry.file && !entry.preview) entry.preview = URL.createObjectURL(entry.file)
    const { record, file, preview } = entry
    return {
      ...(record || { uuid: fileKey(file), filename: file.name, size: file.size, content_type: file.type }),
      url: preview || record.url,
      render_key: file ? fileKey(file) : record.uuid,
      uploading: !record
    }
  }

  const dropPreviews = (entries) => {
    const urls = entries.map((entry) => entry.preview).filter(Boolean)
    if (urls.length) setTimeout(() => urls.forEach((url) => URL.revokeObjectURL(url)), PREVIEW_LIFE_MS)
  }

  const removeBubble = (uuid, part) => {
    conversationStore.removePendingMessage(uuid, part.bubble)
    dropPreviews(part.files)
  }

  function showBubbles (message) {
    const { conversation, type, recipients, replyTo, parts } = message
    const author = {
      id: userStore.userID,
      first_name: userStore.firstName,
      last_name: userStore.lastName,
      avatar_url: userStore.avatar,
      type: UserTypeAgent
    }
    const meta = {}
    for (const field of ['to', 'cc', 'bcc']) if (recipients?.[field]?.length) meta[field] = recipients[field]
    if (recipients?.from) meta.send_from = recipients.from
    parts.forEach((part, index) => {
      // WhatsApp shows the quote on the first of the messages a reply is split into.
      if (index === 0) part.replyTo = replyTo
      part.bubble = conversationStore.addPendingMessage(
        conversation.uuid,
        part.html,
        type === 'private_note',
        author,
        part.files.map(previewOf),
        part.text,
        part.replyTo ? { ...meta, reply_to: part.replyTo } : meta
      )
    })
  }

  // Outside WhatsApp's 24-hour window only a linked device still sends what is not a template.
  async function checkWhatsAppWindow ({ conversation, type, parts }) {
    if (type !== 'reply' || parts.length === 0 || conversation.inbox_channel !== WHATSAPP_CHANNEL) return
    if (isWhatsAppWindowOpen(conversation)) return
    const linked = await whatsAppLinkedStatus(conversation.inbox_id)
    if (linked.ready) return
    // A restricted number sends only templates: say why, not just that the window closed.
    throw new Refused(
      isLinkedBlocked(linked)
        ? linkedBlockLines(linked, t, formatMessageTimestamp).join(' ')
        : t('conversation.whatsapp.error.windowClosed')
    )
  }

  // Waits for the part's files. A file that failed was named in a notice: a text written to go with it stays, files
  // without a text go on without it. Resolves to false when nothing is left to send.
  async function filesReady (uuid, part) {
    if (part.files.every((entry) => entry.record)) return true
    await Promise.all(part.files.map((entry) => entry.uploaded))
    const failed = part.files.filter((entry) => !entry.record)
    if (failed.length > 0) {
      if (part.html) throw new Refused()
      part.files = part.files.filter((entry) => entry.record)
      dropPreviews(failed)
      if (part.files.length === 0) {
        removeBubble(uuid, part)
        return false
      }
    }
    conversationStore.mergeMessageUpdate({
      conversation_uuid: uuid,
      uuid: part.bubble,
      attachments: part.files.map((entry) => conversationStore.pendingAttachment(previewOf(entry)))
    })
    return true
  }

  async function post ({ conversation: { uuid }, type, recipients }, part) {
    const isPrivate = type === 'private_note'
    let sent
    try {
      const response = await api.sendMessage(uuid, {
        sender_type: UserTypeAgent,
        private: isPrivate,
        message: part.html,
        attachments: part.files.map((entry) => entry.record.id),
        mentions: isPrivate ? mentionsIn(part.html) : [],
        to: recipients?.to || [],
        cc: recipients?.cc || [],
        bcc: recipients?.bcc || [],
        send_from: recipients?.from || '',
        echo_id: part.bubble,
        reply_to: part.replyTo?.uuid
      })
      sent = response?.data?.data
    } catch (error) {
      // Refused, the message did not go. Without the server's answer it may have, and going again would repeat it.
      const refused = error.response?.status >= 400 && error.response.status < 500
      if (refused || !(await conversationStore.wasPendingDelivered(uuid, part.bubble))) throw error
      dropPreviews(part.files)
      return
    }
    if (!sent?.uuid) {
      removeBubble(uuid, part)
      return
    }
    // A note comes back as everyone sees it; a reply only needs its name, its status arrives on its own.
    conversationStore.replacePendingMessage(
      uuid,
      part.bubble,
      isPrivate ? sent : { uuid: sent.uuid, id: sent.id, created_at: sent.created_at }
    )
    if (part.files.some((entry) => entry.preview) && sent.attachments?.length) {
      conversationStore.mergeMessageUpdate({
        conversation_uuid: uuid,
        uuid: sent.uuid,
        attachments: sent.attachments.map((attachment, index) => ({
          ...attachment,
          render_key: part.files[index]?.file ? fileKey(part.files[index].file) : attachment.uuid
        }))
      })
    }
    dropPreviews(part.files)
  }

  // The message is out by now: actions that fail come back alone, to be tried again or taken off.
  async function applyMacro ({ conversation: { uuid }, type, macro }) {
    if (!(macro?.id > 0)) return
    try {
      await api.applyMacro(uuid, macro.id, macro.actions || [])
    } catch (error) {
      if (!macro.actions?.length) return
      returnToDraft(uuid, type, draftOf({ macro }))
      toastError(handleHTTPError(error).message)
    }
  }

  async function deliver (message) {
    const { conversation: { uuid }, parts } = message
    await checkWhatsAppWindow(message)
    const hadMessage = parts.length > 0
    while (parts.length > 0) {
      if (await filesReady(uuid, parts[0])) await post(message, parts[0])
      parts.shift()
    }
    if (hadMessage) notificationStore.markAssignmentAsReadForConversation(uuid)
    await applyMacro(message)
  }

  function giveBack (messages, error) {
    const { conversation, type } = messages[0]
    const { uuid } = conversation
    let draft = null
    const uploading = []
    for (const { parts, macro } of messages) {
      const files = parts.flatMap((part) => part.files)
      draft = joinDrafts(draft, draftOf({
        html: parts.find((part) => part.html)?.html,
        files: files.map((entry) => entry.record).filter(Boolean),
        macro
      }))
      uploading.push(...files.filter((entry) => entry.record === undefined))
      parts.forEach((part) => {
        removeBubble(uuid, part)
        messageActions.restoreReply(uuid, part.replyTo)
      })
    }
    const onScreen = returnToDraft(uuid, type, draft)
    for (const entry of uploading) {
      entry.uploaded.then((record) => record && returnToDraft(uuid, type, draftOf({ files: [record] }), { after: true }))
    }

    const reason = error instanceof Refused ? error.message : handleHTTPError(error).message
    if (onScreen) {
      toastError(reason)
      return
    }
    toastError(t('conversation.outbox.keptAsDraft', { name: contactName(conversation), reason }).trim())
  }

  async function run (key) {
    const queue = queues.get(key)
    const { conversation: { uuid }, type } = queue[0]
    while (queue.length > 0) {
      const [message] = queue
      try {
        await deliver(message)
      } catch (error) {
        const unsent = queue.splice(0)
        giveBack(unsent, error)
        unsent.forEach((item) => item.finish(false))
        break
      }
      queue.shift()
      if (queue.length === 0) forgetSentDraft(uuid, type)
      message.finish(true)
    }
    queues.delete(key)
    if (queues.size === 0) window.removeEventListener('beforeunload', askBeforeLeaving)
  }

  /**
   * Sends a message once the ones before it in its conversation are out. It shows in the conversation at once.
   *
   * @param {object} message
   * @param {object} message.conversation the conversation it was written in
   * @param {'reply'|'private_note'} message.type
   * @param {string} [message.html]
   * @param {string} [message.text] the same without formatting
   * @param {object[]} [message.files] staged files, as messageParts takes them
   * @param {{ id: number, actions: object[] }} [message.macro] applied after the message
   * @param {{ to: string[], cc: string[], bcc: string[], from: string }} [message.recipients] of an email
   * @param {object} [message.replyTo] the message it quotes
   * @returns {Promise<boolean>} whether it went out
   */
  function send (message) {
    const entry = { ...message, parts: messageParts(message) }
    for (const file of entry.parts.flatMap((part) => part.files)) {
      // undefined while it uploads, null when it failed.
      file.uploaded?.then((record) => { file.record = record })
    }
    showBubbles(entry)
    const key = `${message.conversation.uuid}::${message.type}`
    return new Promise((resolve) => {
      entry.finish = resolve
      const queue = queues.get(key)
      if (queue) {
        queue.push(entry)
        return
      }
      if (queues.size === 0) window.addEventListener('beforeunload', askBeforeLeaving)
      queues.set(key, [entry])
      run(key)
    })
  }

  /**
   * Sends a recorded voice message. Nothing else keeps the recording, so when it cannot be uploaded the notice offers to
   * try again.
   *
   * @param {object} message as send takes it, without content
   * @param {File} file
   */
  function sendVoice (message, file) {
    const uploaded = api
      .uploadMedia({ files: file, linked_model: 'messages' })
      .then((response) => response.data.data)
      .catch((error) => {
        toastError(
          t('conversation.voice.notSent', {
            name: contactName(message.conversation),
            reason: handleHTTPError(error).message
          }),
          { label: t('globals.terms.tryAgain'), onClick: () => sendVoice(message, file) }
        )
        return null
      })
    return send({ ...message, files: [{ file, uploaded }] })
  }

  return { send, sendVoice }
})
