<template>
  <Popover v-model:open="open">
    <PopoverTrigger as-child>
      <!-- WhatsApp's pill: each emoji once, then how many reacted when more than one did. -->
      <button
        type="button"
        class="flex h-[26px] items-center gap-0.5 rounded-full border border-[color:var(--chat-wallpaper)] bg-card px-1 shadow-[0_1px_0_rgba(0,0,0,0.07),0_0_3px_rgba(0,0,0,0.04)] outline-none transition-[filter] hover:brightness-[0.98] focus-visible:ring-2 focus-visible:ring-ring dark:hover:brightness-110"
        :aria-label="t('conversation.reactions.title', total)"
      >
        <span v-for="group in groups.slice(0, 3)" :key="group.emoji" class="text-[17px] leading-none">
          {{ group.emoji }}
        </span>
        <span v-if="total > 1" class="px-0.5 text-[13px] leading-none tabular-nums text-muted-foreground">
          {{ total }}
        </span>
      </button>
    </PopoverTrigger>
    <PopoverContent
      side="top"
      :align="outgoing ? 'end' : 'start'"
      :side-offset="6"
      class="w-[375px] rounded-2xl p-0 shadow-[0_4px_20px_rgba(11,20,26,0.1),0_8px_17px_rgba(11,20,26,0.16)]"
    >
      <p class="px-3 pt-4 text-sm font-semibold leading-5 text-muted-foreground">
        {{ t('conversation.reactions.title', total) }}
      </p>
      <div class="flex flex-wrap items-center gap-2 px-3 pb-3 pt-2" role="tablist">
        <button
          v-if="canReact"
          type="button"
          class="flex h-8 w-9 items-center justify-center rounded-full border border-black/20 text-muted-foreground transition-colors hover:bg-[var(--chat-hover)] hover:text-foreground dark:border-white/20"
          :aria-label="t('conversation.message.react')"
          @click="addReaction"
        >
          <SmilePlus class="size-5" aria-hidden="true" />
        </button>
        <button
          v-if="groups.length > 1"
          type="button"
          role="tab"
          :aria-selected="tab === ''"
          :class="tabClass('')"
          class="px-3"
          @click="tab = ''"
        >
          {{ t('conversation.reactions.all') }} {{ total }}
        </button>
        <button
          v-for="group in groups"
          :key="group.emoji"
          type="button"
          role="tab"
          :aria-selected="tab === group.emoji || groups.length === 1"
          :class="tabClass(group.emoji)"
          class="gap-1 pl-3 pr-2"
          @click="tab = group.emoji"
        >
          <span class="text-[17px] leading-none">{{ group.emoji }}</span>
          <span class="tabular-nums">{{ group.count }}</span>
        </button>
      </div>
      <div class="h-px bg-border" />
      <ul class="py-2" role="tabpanel">
        <li v-for="entry in visible" :key="entry.from + entry.emoji">
          <component
            :is="isRemovable(entry) ? 'button' : 'div'"
            :type="isRemovable(entry) ? 'button' : undefined"
            class="mx-2.5 flex h-[52px] w-[calc(100%-20px)] items-center gap-3 rounded-xl px-2 text-left"
            :class="{ 'transition-colors hover:bg-[var(--chat-hover)] focus-visible:bg-[var(--chat-hover)] outline-none': isRemovable(entry) }"
            @click="isRemovable(entry) && removeReaction()"
          >
            <Avatar class="size-10 shrink-0">
              <AvatarImage v-if="avatarOf(entry)" :src="avatarOf(entry)" alt="" />
              <AvatarFallback class="text-sm">{{ initialsOf(entry) }}</AvatarFallback>
            </Avatar>
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="truncate text-[15px] leading-5 text-foreground">{{ nameOf(entry) }}</span>
              <span v-if="isRemovable(entry)" class="truncate text-[13px] leading-5 text-muted-foreground">
                {{ t('conversation.reactions.clickToRemove') }}
              </span>
            </span>
            <span class="text-[22px] leading-none">{{ entry.emoji }}</span>
          </component>
        </li>
      </ul>
    </PopoverContent>
  </Popover>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { SmilePlus } from 'lucide-vue-next'
import { Popover, PopoverContent, PopoverTrigger } from '@shared-ui/components/ui/popover'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import { getInitials } from '@shared-ui/utils/string.js'
import { useConversationStore } from '@main/stores/conversation'
import { useUserStore } from '@main/stores/user'
import { businessName, groupReactions, PARTICIPANT_AGENT } from './messageActions.js'

const props = defineProps({
  reactions: { type: Array, default: () => [] },
  outgoing: { type: Boolean, default: false },
  // The business's own reaction can be taken back, and another one added, while WhatsApp takes them.
  canReact: { type: Boolean, default: false }
})
const emit = defineEmits(['remove', 'add'])

const { t } = useI18n()
const conversationStore = useConversationStore()
const userStore = useUserStore()

const open = ref(false)
const tab = ref('')
watch(open, (isOpen) => {
  if (isOpen) tab.value = ''
})

const groups = computed(() => groupReactions(props.reactions))
const total = computed(() => groups.value.reduce((sum, g) => sum + g.count, 0))

// Newest first, as WhatsApp lists them.
const visible = computed(() => {
  const all = (props.reactions || []).filter((r) => r?.emoji && (!tab.value || r.emoji === tab.value))
  return [...all].sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
})

const tabClass = (emoji) => [
  'flex h-8 items-center rounded-full border text-sm transition-colors',
  tab.value === emoji || (emoji && groups.value.length === 1)
    ? 'border-transparent bg-[var(--chat-selected)] text-foreground'
    : 'border-black/20 text-muted-foreground hover:bg-[var(--chat-hover)] dark:border-white/20'
]

const isBusiness = (entry) => entry.from === PARTICIPANT_AGENT
const isRemovable = (entry) => props.canReact && isBusiness(entry)
const contactName = computed(() => conversationStore.currentContactName?.trim() || '')

const nameOf = (entry) =>
  isBusiness(entry)
    ? businessName(
        { userID: userStore.userID, authorID: entry.user_id, author: entry.name },
        { you: t('globals.terms.you'), business: t('conversation.reactions.business') }
      )
    : contactName.value

const avatarOf = (entry) => {
  if (!isBusiness(entry)) return conversationStore.current?.contact?.avatar_url || ''
  return String(entry.user_id) === String(userStore.userID) ? userStore.avatar : ''
}

const initialsOf = (entry) => {
  const [first = '', ...rest] = nameOf(entry).split(' ')
  return getInitials(first, rest.join(' ')) || '?'
}

const removeReaction = () => {
  open.value = false
  emit('remove')
}

const addReaction = () => {
  open.value = false
  emit('add')
}
</script>
