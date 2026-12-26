import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import IconCheckBox from '~icons/material-symbols/check-box-outline-rounded'
import { useConversationStore } from '@main/stores/conversation'
import { useBulkActionPermissions } from '@main/composables/useBulkActionPermissions'
import { SECTIONS } from '../sections'

export const isConversationListRoute = (route) =>
  route.path.startsWith('/inboxes') && route.name !== 'search'

export function useListCommands() {
  const route = useRoute()
  const { t } = useI18n()
  const conversationStore = useConversationStore()
  const { canBulkAct } = useBulkActionPermissions()

  const section = SECTIONS.LIST

  return computed(() => {
    if (!isConversationListRoute(route)) return []
    const commands = []

    // The list is one fixed feed (every status, newest first): no status or sort commands.
    if (canBulkAct.value && conversationStore.conversationsList.length) {
      commands.push({
        id: 'list.select-all',
        label: t('conversation.bulkActions.selectAll'),
        keywords: ['bulk'],
        section,
        icon: IconCheckBox,
        run: () => conversationStore.selectAll()
      })
    }

    return commands
  })
}
