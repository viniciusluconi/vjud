<template>
  <!-- WhatsApp's list over the composer. The mousedown guard keeps the cursor in the box. -->
  <div
    v-if="open"
    :class="[MENU_SURFACE, 'absolute inset-x-0 bottom-full z-20 mb-2 flex !max-w-none max-h-[min(21rem,45dvh)] flex-col overflow-hidden']"
    @mousedown.prevent
  >
    <span :id="`${id}-title`" class="shrink-0 px-4 pb-1 pt-2.5 text-sm font-semibold text-muted-foreground">
      {{ t(kind === 'command' ? 'juno.commands' : 'juno.pickConversation') }}
    </span>
    <p v-if="!items.length" class="px-4 pb-3 pt-1 text-sm text-muted-foreground">{{ t('globals.messages.noResultsFound') }}</p>
    <div v-else :id="id" ref="listEl" role="listbox" :aria-labelledby="`${id}-title`" class="min-h-0 overflow-y-auto overscroll-contain px-1 pb-1">
      <button
        v-for="(item, index) in items"
        :id="`${id}-${index}`"
        :key="item.key || item.uuid"
        type="button"
        role="option"
        tabindex="-1"
        :aria-selected="index === selected"
        class="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left"
        :class="index === selected ? 'bg-[var(--chat-hover)]' : 'can-hover:hover:bg-[var(--chat-hover)]'"
        @click="menu.pick(item)"
      >
        <template v-if="kind === 'command'">
          <component :is="ICONS[item.key] || IconBolt" class="size-5 shrink-0 text-primary" aria-hidden="true" />
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm leading-5">
              <span class="font-semibold">/{{ item.name }}</span>
              <span v-if="item.hint" class="ml-1 text-muted-foreground">{{ item.hint }}</span>
            </span>
            <span class="block truncate text-sm leading-5 text-muted-foreground">{{ item.description }}</span>
          </span>
        </template>
        <template v-else>
          <Avatar class="size-9 shrink-0">
            <AvatarImage v-if="item.avatar_url" :src="item.avatar_url" alt="" class="object-cover" />
            <AvatarFallback :name="item.name" />
          </Avatar>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium leading-5">{{ item.name }}</span>
            <span class="block truncate text-xs leading-4 text-muted-foreground">
              {{ [`#${item.number}`, item.phone !== item.name && item.phone, item.inbox].filter(Boolean).join(' · ') }}
            </span>
          </span>
          <time v-if="item.last_message_at" class="shrink-0 text-xs text-muted-foreground" :datetime="item.last_message_at">
            {{ listTime(item.last_message_at, { locale, t }) }}
          </time>
        </template>
      </button>
    </div>
  </div>
  <!-- What to write after the command that was picked. -->
  <p
    v-else-if="hint"
    :class="[MENU_SURFACE, 'absolute bottom-full left-0 z-20 mb-2 max-w-full truncate px-4 py-2 text-sm']"
    aria-live="polite"
  >
    <span class="font-semibold">/{{ hint.name }}</span>
    <span class="ml-1 text-muted-foreground">{{ hint.hint }}</span>
  </p>
</template>

<script setup>
import { nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconBolt from '~icons/material-symbols/bolt-outline-rounded'
import IconDescription from '~icons/material-symbols/description-outline-rounded'
import IconEditNote from '~icons/material-symbols/edit-note-outline-rounded'
import IconGavel from '~icons/material-symbols/gavel-outline-rounded'
import IconLightbulb from '~icons/material-symbols/lightbulb-outline-rounded'
import IconMarkChatUnread from '~icons/material-symbols/mark-chat-unread-outline-rounded'
import IconPsychology from '~icons/material-symbols/psychology-outline-rounded'
import IconReply from '~icons/material-symbols/reply-outline-rounded'
import IconSchool from '~icons/material-symbols/school-outline-rounded'
import IconSpellcheck from '~icons/material-symbols/spellcheck-outline-rounded'
import IconSummarize from '~icons/material-symbols/summarize-outline-rounded'
import IconDelete from '~icons/material-symbols/delete-outline-rounded'
import IconToday from '~icons/material-symbols/today-outline-rounded'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import { MENU_SURFACE } from '@shared-ui/lib/surfaces'
import { listTime } from '@main/features/aiThread/aiThread.js'

const ICONS = {
  learn: IconSchool,
  forget: IconDelete,
  memory: IconPsychology,
  today: IconToday,
  pending: IconMarkChatUnread,
  summarize: IconSummarize,
  reply: IconReply,
  documents: IconDescription,
  case: IconGavel,
  explain: IconLightbulb,
  revise: IconSpellcheck,
  note: IconEditNote
}

const props = defineProps({
  id: { type: String, required: true },
  // What useComposerMenu returns.
  menu: { type: Object, required: true }
})
const { kind, items, selected, open, hint } = props.menu
const { t, locale } = useI18n()

const listEl = ref(null)
watch(selected, (index) => nextTick(() => listEl.value?.children[index]?.scrollIntoView?.({ block: 'nearest' })))
</script>
