<template>
  <!-- WhatsApp's "Sources" drawer: here, what Juno looked up and did for an answer, in order. -->
  <ol class="space-y-2 px-3 pb-8 pt-3">
    <li v-for="step in toolSteps(message)" :key="step.id">
      <component
        :is="stepRoute(step) ? RouterLink : 'div'"
        :to="stepRoute(step) || undefined"
        class="flex min-h-[72px] items-center gap-4 rounded-lg p-4 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        :class="{ 'can-hover:hover:bg-[var(--chat-hover)]': stepRoute(step) }"
      >
        <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground/[0.06] text-muted-foreground">
          <component :is="ICONS[step.tool] || IconSettings" class="size-5" aria-hidden="true" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block text-sm leading-5">{{ step.label }}</span>
          <span v-if="step.detail" class="line-clamp-3 whitespace-pre-line text-xs text-muted-foreground">{{ step.detail }}</span>
          <span v-if="FAILED[step.status]" class="block text-xs text-destructive">{{ t(FAILED[step.status]) }}</span>
        </span>
        <IconChevronRight v-if="stepRoute(step)" class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </component>
    </li>
  </ol>
</template>

<script setup>
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import IconAddReaction from '~icons/material-symbols/add-reaction-outline'
import IconChevronRight from '~icons/material-symbols/chevron-right'
import IconDescription from '~icons/material-symbols/description-outline'
import IconEditNote from '~icons/material-symbols/edit-note-outline'
import IconFolderOpen from '~icons/material-symbols/folder-open-outline'
import IconForum from '~icons/material-symbols/forum-outline'
import IconMenuBook from '~icons/material-symbols/menu-book-outline'
import IconPersonSearch from '~icons/material-symbols/person-search-outline'
import IconSearch from '~icons/material-symbols/search-outline'
import IconSend from '~icons/material-symbols/send-outline'
import IconSettings from '~icons/material-symbols/settings-outline'
import { stepRoute, toolSteps } from './junoMessages'

const ICONS = {
  find_conversations: IconForum,
  read_conversation: IconForum,
  update_conversation: IconForum,
  search_messages: IconSearch,
  find_contacts: IconPersonSearch,
  list_files: IconFolderOpen,
  open_file: IconDescription,
  list_templates: IconDescription,
  search_articles: IconMenuBook,
  send_message: IconSend,
  send_template: IconSend,
  write_note: IconEditNote,
  act_on_message: IconAddReaction
}
const FAILED = { failed: 'juno.stepFailed', declined: 'juno.stepDeclined' }

defineProps({
  message: { type: Object, required: true }
})
const { t } = useI18n()
</script>
