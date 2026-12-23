import { useI18n } from 'vue-i18n'
import { useWidgetStore } from '@widget/store/widget.js'

const isUserMessage = (author) => author?.type === 'contact' || author?.type === 'visitor'
const initial = (name) => name?.charAt(0)?.toUpperCase() || '?'

// Who a conversation row shows: the last agent who wrote, else the assignee, else the brand.
export function useConversationAvatar () {
  const widgetStore = useWidgetStore()
  const { t } = useI18n()

  const senderLabel = (conversation) => {
    const author = conversation.last_message?.author
    if (!author) return ''
    if (isUserMessage(author)) return t('globals.terms.you')
    return author.first_name || ''
  }

  // The name in bold on the row: the agent the visitor talks to, or the brand.
  const partnerName = (conversation) => {
    const author = conversation.last_message?.author
    if (author && !isUserMessage(author)) return author.first_name || widgetStore.config.brand_name
    if (conversation.assignee?.id > 0) return conversation.assignee.first_name
    return widgetStore.config.brand_name
  }

  const avatarUrl = (conversation) => {
    const author = conversation.last_message?.author
    if (isUserMessage(author)) {
      const assignee = conversation.assignee
      if (assignee?.id > 0) return assignee.avatar_url || ''
      return widgetStore.branding?.launcher?.logo_url || ''
    }
    return author?.avatar_url || ''
  }

  const avatarFallback = (conversation) => {
    const author = conversation.last_message?.author
    if (isUserMessage(author)) {
      const assignee = conversation.assignee
      if (assignee?.id > 0) return initial(assignee.first_name)
      return initial(widgetStore.config.brand_name)
    }
    return initial(author?.first_name)
  }

  // The letters a teammate without a photo shows in place of the icon.
  const avatarText = (conversation) => {
    const author = conversation.last_message?.author
    return (isUserMessage(author) ? conversation.assignee : author)?.avatar_text || ''
  }

  return { senderLabel, partnerName, avatarUrl, avatarFallback, avatarText, isUserMessage }
}
