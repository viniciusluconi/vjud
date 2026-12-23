// Opens the chat with someone picked in the panel: the conversation they already have in the
// inbox, or an empty chat waiting for its first message.
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { useEmitter } from '@main/composables/useEmitter'
import api from '@main/api'
import { useNewWhatsAppChat } from './useNewWhatsAppChat.js'

export function useStartChat () {
  const router = useRouter()
  const { t } = useI18n()
  const emitter = useEmitter()
  const { startDraft, clearDraft, closePanel } = useNewWhatsAppChat()

  const showError = (description) =>
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { variant: 'destructive', description })

  const openConversation = (uuid) => {
    closePanel()
    clearDraft()
    return router.push({ name: 'inbox-conversation', params: { uuid, type: 'all' } })
  }

  const openDraft = (target) => {
    startDraft(target)
    closePanel()
    return router.push({ name: 'inbox-new-conversation', params: { type: 'all' } })
  }

  // Resolves to whether a chat opened.
  const startWithContact = async (contact, inboxId) => {
    try {
      const { exists, uuid } = (await api.getWhatsAppOpenConversation(contact.id, inboxId)).data.data
      if (exists && !uuid) {
        showError(t('conversation.newChat.noAccess'))
        return false
      }
      await (uuid ? openConversation(uuid) : openDraft({ inboxId, contact }))
      return true
    } catch (error) {
      showError(handleHTTPError(error).message)
      return false
    }
  }

  // number: { country, number, first_name?, last_name? }. WhatsApp says whether someone has it.
  const startWithNumber = async ({ country, number, first_name = '', last_name = '' }, inboxId) => {
    try {
      const found = (
        await api.lookupWhatsAppNumber(inboxId, {
          phone_number: number,
          phone_number_country_code: country
        })
      ).data.data
      if (found.contact) return await startWithContact(found.contact, inboxId)
      await openDraft({
        inboxId,
        phone_number: `+${found.phone_number}`,
        country,
        first_name,
        last_name
      })
      return true
    } catch (error) {
      showError(handleHTTPError(error).message)
      return false
    }
  }

  return { startWithContact, startWithNumber, openConversation, showError }
}
