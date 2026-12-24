<template>
  <!-- Juno's row in the conversation list, laid out as a conversation's. -->
  <ContextMenu>
    <ContextMenuTrigger as-child>
      <router-link
        :to="{ name: 'inbox-juno-conversation', params: { type: 'all' } }"
        :aria-current="isCurrent ? 'page' : undefined"
        class="group relative flex h-[72px] cursor-pointer items-center gap-[15px] rounded-lg pl-[13px] pr-[15px] transition-colors duration-150 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        :class="rowClass"
        data-testid="juno-row"
      >
        <JunoAvatar size="lg" />

        <div class="min-w-0 flex-1">
          <div class="flex items-baseline justify-between gap-2">
            <h3 class="flex min-w-0 items-center gap-1 text-base font-normal leading-6 text-foreground">
              <span class="truncate">{{ t('juno.name') }}</span>
              <IconVerifiedFilled class="size-3.5 shrink-0 text-primary" role="img" :aria-label="t('juno.badge')" />
            </h3>
            <span
              class="shrink-0 whitespace-nowrap text-xs tabular-nums"
              :class="unread ? 'font-semibold text-success' : 'text-muted-foreground'"
            >
              {{ time }}
            </span>
          </div>

          <div class="mt-0.5 flex h-5 items-center gap-1">
            <p class="min-w-0 flex-1 truncate text-sm leading-5 text-muted-foreground">
              <template v-if="draft && !isCurrent && !isWriting(message)">
                <span class="font-semibold text-success">{{ t('globals.terms.draft') }}:</span>
                {{ draft }}
              </template>
              <template v-else>
                <IconReply
                  v-if="isMine(message)"
                  class="mr-0.5 inline-block size-3.5 align-[-2px]"
                  aria-hidden="true"
                /><span :class="{ 'text-success': isWriting(message) }">{{ previewText(message, t) }}</span>
              </template>
            </p>
            <span
              v-if="unread"
              class="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-success px-1 text-xs font-semibold text-white"
              :aria-label="t('juno.newAnswer')"
            >
              {{ unread }}
            </span>
            <!-- As in the other rows, the chevron slides in under the pointer. -->
            <div
              class="flex shrink-0 justify-end transition-[width,opacity] duration-150"
              :class="
                menuOpen
                  ? 'w-6 opacity-100'
                  : 'pointer-events-none w-0 opacity-0 can-hover:group-hover:pointer-events-auto can-hover:group-hover:w-6 can-hover:group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:w-6 group-focus-within:opacity-100'
              "
              @click.prevent.stop
            >
              <DropdownMenu v-model:open="menuOpen">
                <DropdownMenuTrigger as-child>
                  <button
                    type="button"
                    class="flex size-6 shrink-0 items-center justify-end text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    :aria-label="t('globals.messages.moreActions')"
                  >
                    <IconExpandMore class="size-5" aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" class="min-w-56">
                  <DropdownMenuItem class="text-destructive focus:text-destructive" @select="deleting = true">
                    <IconDelete aria-hidden="true" />
                    {{ t('conversation.deleteChat') }}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      </router-link>
    </ContextMenuTrigger>
    <ContextMenuContent class="min-w-56">
      <ContextMenuItem class="text-destructive focus:text-destructive" @select="deleteAfterMenu">
        <IconDelete aria-hidden="true" />
        {{ t('conversation.deleteChat') }}
      </ContextMenuItem>
    </ContextMenuContent>
  </ContextMenu>

  <JunoDeleteDialog v-model:open="deleting" />
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useNow } from '@vueuse/core'
import IconDelete from '~icons/material-symbols/delete-outline'
import IconExpandMore from '~icons/material-symbols/expand-more'
import IconReply from '~icons/material-symbols/reply-outline'
import IconVerifiedFilled from '~icons/material-symbols/verified'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@shared-ui/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@shared-ui/components/ui/dropdown-menu'
import { listTime } from '@main/features/aiThread/aiThread.js'
import { useJunoStore } from '@main/stores/juno'
import JunoAvatar from './JunoAvatar.vue'
import JunoDeleteDialog from './JunoDeleteDialog.vue'
import { isMine, isWriting, previewText } from './junoMessages'

const props = defineProps({
  // The last one of the conversation.
  message: { type: Object, required: true }
})

const { t, locale } = useI18n()
const route = useRoute()
const store = useJunoStore()
const now = useNow({ interval: 60000 })

const menuOpen = ref(false)
const deleting = ref(false)

const isCurrent = computed(() => route.name === 'inbox-juno-conversation')
const unread = computed(() => store.unread.size)
const draft = computed(() => store.draft.trim())
const time = computed(() => listTime(props.message.created_at, { now: now.value, locale: locale.value, t }))

// Asked right away, the closing menu would take the keyboard focus from the question.
const deleteAfterMenu = () => setTimeout(() => (deleting.value = true))

const rowClass = computed(() => {
  if (isCurrent.value) return 'bg-[var(--chat-selected)]'
  return menuOpen.value ? 'bg-[var(--chat-hover)]' : 'can-hover:hover:bg-[var(--chat-hover)]'
})
</script>
