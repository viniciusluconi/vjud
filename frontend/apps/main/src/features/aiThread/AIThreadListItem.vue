<template>
  <!-- A pinned row of the conversation list, laid out as a conversation row: the assistant's
       conversation with the team. -->
  <router-link
    :to="threadRoute"
    :aria-current="isCurrent ? 'page' : undefined"
    class="group relative flex h-[72px] cursor-pointer items-center gap-[15px] rounded-lg pl-[13px] pr-[15px] transition-colors duration-150 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    :class="isCurrent ? 'bg-[var(--chat-selected)]' : 'can-hover:hover:bg-[var(--chat-hover)]'"
    data-testid="ai-thread-row"
  >
    <AIThreadAvatar :url="thread.avatar_url || ''" :name="thread.name" />

    <div class="min-w-0 flex-1">
      <div class="flex items-baseline justify-between gap-2">
        <h3 class="min-w-0 truncate text-base font-normal leading-[21px] text-foreground" :title="thread.name">
          {{ thread.name }}
        </h3>
        <span
          v-if="thread.last"
          class="shrink-0 whitespace-nowrap text-xs leading-4 tabular-nums"
          :class="isUnread ? 'font-semibold text-brand' : 'text-muted-foreground'"
        >
          {{ time }}
        </span>
      </div>
      <div class="mt-0.5 flex h-5 items-center gap-1">
        <p class="min-w-0 flex-1 truncate text-sm leading-5 text-muted-foreground">
          <template v-if="thread.last">
            <IconDoneAll
              v-if="thread.last.author !== 'ai'"
              class="chat-tick-read mr-0.5 inline-block size-[18px] align-[-4px]"
              aria-hidden="true"
            />{{ preview }}
          </template>
          <template v-else>{{ t('aiThread.empty') }}</template>
        </p>
        <span
          v-if="thread.pending > 0"
          class="flex h-5 shrink-0 items-center rounded-full bg-tonal px-2 text-xs font-semibold text-tonal-foreground"
          data-testid="ai-thread-pending"
        >
          {{ t('aiThread.pendingCount', thread.pending) }}
        </span>
        <IconKeep
          class="size-5 shrink-0 text-muted-foreground"
          role="img"
          :aria-label="t('aiThread.pinned')"
        />
        <span
          v-if="isUnread"
          class="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-unread px-1 text-xs font-semibold text-unread-foreground"
          :aria-label="t('aiThread.unreadCount', thread.unread)"
        >
          {{ thread.unread > 99 ? '99+' : thread.unread }}
        </span>
      </div>
    </div>
  </router-link>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import IconDoneAll from '~icons/material-symbols/tick-twice-rounded'
import IconKeep from '~icons/material-symbols/keep-outline-rounded'
import AIThreadAvatar from './AIThreadAvatar.vue'
import { listTime, quoteText } from './aiThread.js'

const props = defineProps({
  thread: { type: Object, required: true }
})

const route = useRoute()
const { t, locale } = useI18n()

const now = ref(new Date())
let timer = null
onMounted(() => {
  timer = setInterval(() => (now.value = new Date()), 60000)
})
onUnmounted(() => clearInterval(timer))

const threadRoute = computed(() => ({
  name: 'inbox-ai-conversation',
  params: { type: route.params.type || 'all', assistantID: String(props.thread.assistant_id) }
}))

const isCurrent = computed(
  () => route.name === 'inbox-ai-conversation' && Number(route.params.assistantID) === Number(props.thread.assistant_id)
)
const isUnread = computed(() => props.thread.unread > 0)
const time = computed(() => listTime(props.thread.last?.created_at, { now: now.value, locale: locale.value, t }))
const preview = computed(() => quoteText(props.thread.last))
</script>
