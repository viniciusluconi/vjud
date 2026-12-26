<template>
  <!-- Meta AI's suggestions, over the composer until the first message. -->
  <div class="flex shrink-0 gap-2 overflow-x-auto px-5 py-2 [scrollbar-width:none]" role="group" :aria-label="t('juno.suggestions')">
    <button
      v-for="suggestion in suggestions"
      :key="suggestion.key"
      type="button"
      class="flex h-[37px] shrink-0 items-center gap-2 rounded-[14px] bg-card/60 pl-3 pr-4 text-sm font-medium leading-[21px] outline-none transition-colors hover:bg-card focus-visible:ring-2 focus-visible:ring-ring"
      @click="emit('pick', t(`juno.suggestion.${suggestion.key}.ask`))"
    >
      <component :is="suggestion.icon" class="size-5 text-primary" aria-hidden="true" />
      {{ t(`juno.suggestion.${suggestion.key}.label`) }}
    </button>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconBarChart from '~icons/material-symbols/bar-chart-rounded'
import IconDescription from '~icons/material-symbols/description-outline-rounded'
import IconGavel from '~icons/material-symbols/gavel-outline-rounded'
import IconHelp from '~icons/material-symbols/help-outline-rounded'
import IconMarkChatUnread from '~icons/material-symbols/mark-chat-unread-outline-rounded'
import { permissions as perms } from '@main/constants/permissions.js'
import { useUserStore } from '@main/stores/user'

const emit = defineEmits(['pick'])
const { t } = useI18n()
const userStore = useUserStore()

const suggestions = computed(() =>
  [
    { key: 'waiting', icon: IconMarkChatUnread, show: userStore.can(perms.MESSAGES_READ) },
    { key: 'template', icon: IconDescription, show: userStore.can(perms.MESSAGES_WRITE) },
    { key: 'cases', icon: IconGavel, show: userStore.can('viajud:read') },
    { key: 'week', icon: IconBarChart, show: userStore.hasReportTabPermissions },
    { key: 'abilities', icon: IconHelp, show: true }
  ].filter((suggestion) => suggestion.show)
)
</script>
