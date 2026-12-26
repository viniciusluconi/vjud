<template>
  <div
    role="toolbar"
    :aria-label="t('conversation.bulkActions.toolbar')"
    class="mx-2.5 mb-1 flex min-h-12 shrink-0 flex-wrap items-center gap-1 rounded-lg bg-[var(--chat-hover)] py-1 pl-[13px] pr-1.5"
  >
    <Checkbox
      :checked="conversationStore.allSelected"
      @update:checked="toggleSelectAll"
      :aria-label="t('conversation.bulkActions.selectAll')"
      class="mx-[15px]"
    />
    <span
      class="mr-1 inline-block min-w-20 whitespace-nowrap text-sm tabular-nums"
      aria-live="polite"
    >
      {{ t('conversation.bulkActions.selected', conversationStore.selectedCount, { count: conversationStore.selectedCount }) }}
    </span>

    <!-- Assign Agent -->
    <SelectAgentCombobox
      v-if="canAssignAgent"
      include-none
      block-away-reassigning
      align="start"
      @select="(item) => onAssigneeSelect('user', item)"
    >
      <template #trigger>
        <Button
          variant="ghost"
          size="icon-sm"
          :disabled="bulkLoading"
          :title="t('actions.assignAgent')"
          :aria-label="t('actions.assignAgent')"
        >
          <IconPersonAdd />
        </Button>
      </template>
    </SelectAgentCombobox>

    <!-- Assign Team -->
    <SelectTeamCombobox
      v-if="canAssignTeam"
      include-none
      align="start"
      @select="(item) => onAssigneeSelect('team', item)"
    >
      <template #trigger>
        <Button
          variant="ghost"
          size="icon-sm"
          :disabled="bulkLoading"
          :title="t('actions.assignTeam')"
          :aria-label="t('actions.assignTeam')"
        >
          <IconGroup />
        </Button>
      </template>
    </SelectTeamCombobox>

    <!-- Add Tag -->
    <SelectTagCombobox
      v-if="canUpdateTags"
      align="start"
      @select="onTagSelect"
    >
      <template #trigger>
        <Button
          variant="ghost"
          size="icon-sm"
          :disabled="bulkLoading"
          :title="t('actions.addTags')"
          :aria-label="t('actions.addTags')"
        >
          <IconSell />
        </Button>
      </template>
    </SelectTagCombobox>

    <Spinner v-if="bulkLoading" size="sm" :absolute="false" :center="false" class="ml-2" />

    <Button
      variant="ghost"
      size="icon-sm"
      class="ml-auto"
      :aria-label="t('conversation.bulkActions.clearSelection')"
      @click="conversationStore.clearSelection()"
    >
      <IconClose />
    </Button>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconGroup from '~icons/material-symbols/group-outline-rounded'
import IconPersonAdd from '~icons/material-symbols/person-add-outline-rounded'
import IconSell from '~icons/material-symbols/sell-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { Checkbox } from '@shared-ui/components/ui/checkbox'
import SelectAgentCombobox from '@main/components/combobox/SelectAgentCombobox.vue'
import SelectTeamCombobox from '@main/components/combobox/SelectTeamCombobox.vue'
import SelectTagCombobox from '@main/components/combobox/SelectTagCombobox.vue'
import { useConversationStore } from '@/stores/conversation'
import { useBulkActionPermissions } from '@/composables/useBulkActionPermissions'
import { useBulkActions } from '@/composables/useBulkActions'
import { Spinner } from '@shared-ui/components/ui/spinner'

const conversationStore = useConversationStore()
const { t } = useI18n()
const { bulkLoading, bulkAssign, bulkAddTag } = useBulkActions()

const { canAssignAgent, canAssignTeam, canUpdateTags } = useBulkActionPermissions()

const toggleSelectAll = () => {
  if (conversationStore.allSelected) {
    conversationStore.clearSelection()
  } else {
    conversationStore.selectAll()
  }
}

const onAssigneeSelect = (assigneeType, item) => bulkAssign(assigneeType, item.value)

const onTagSelect = (item) => bulkAddTag(item.value)
</script>
