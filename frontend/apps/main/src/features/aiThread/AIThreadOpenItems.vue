<template>
  <!-- What waits in the thread: requests and messages to confirm, then the scheduled returns. -->
  <Popover v-model:open="isOpen">
    <Tooltip>
      <TooltipTrigger as-child>
        <PopoverTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="relative text-foreground hover:bg-[var(--chat-hover)] hover:text-foreground max-lg:size-11"
            :aria-label="buttonLabel"
            data-testid="ai-thread-open-items"
          >
            <IconChecklist aria-hidden="true" />
            <span
              v-if="awaiting.length"
              class="absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold leading-none text-primary-foreground"
              aria-hidden="true"
            >
              {{ awaiting.length > 99 ? '99+' : awaiting.length }}
            </span>
          </Button>
        </PopoverTrigger>
      </TooltipTrigger>
      <TooltipContent>{{ t('aiThread.open.title') }}</TooltipContent>
    </Tooltip>
    <PopoverContent align="end" class="w-[340px] p-1.5">
      <p class="ui-subheading px-2.5 pb-1 pt-1.5">{{ t('aiThread.open.title') }}</p>

      <template v-for="group in groups" :key="group.key">
        <p v-if="group.items.length" class="px-2.5 pb-1 pt-2 text-xs font-medium text-muted-foreground">
          {{ t(group.labelKey) }}
        </p>
        <button
          v-for="item in group.items"
          :key="item.uuid"
          type="button"
          class="flex w-full items-start gap-3 rounded-xl px-2.5 py-2 text-left outline-none transition-colors hover:bg-[var(--chat-hover)] focus-visible:bg-[var(--chat-hover)]"
          @click="jump(item)"
        >
          <component :is="iconOf(item)" class="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <span class="min-w-0 flex-1">
            <span class="flex items-baseline justify-between gap-2">
              <span class="truncate text-sm font-medium">{{ titleOf(item) }}</span>
              <span class="shrink-0 text-xs tabular-nums text-muted-foreground">{{ timeOf(item) }}</span>
            </span>
            <span class="line-clamp-2 text-xs leading-4 text-muted-foreground">{{ summaryOf(item) }}</span>
          </span>
        </button>
      </template>

      <p v-if="!awaiting.length && !scheduled.length" class="px-2.5 py-6 text-center text-sm text-muted-foreground">
        {{ t('aiThread.open.empty') }}
      </p>
    </PopoverContent>
  </Popover>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconChat from '~icons/material-symbols/chat-outline-rounded'
import IconChecklist from '~icons/material-symbols/checklist-outline-rounded'
import IconEventUpcoming from '~icons/material-symbols/event-upcoming-outline-rounded'
import IconSend from '~icons/material-symbols/send-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@shared-ui/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import { useAIThreadStore } from '@main/stores/aiThread'
import { formatWhen, isAwaitingTeam, kindLabelKey, quoteText, threadMeta } from './aiThread.js'

const props = defineProps({
  assistantId: { type: Number, required: true }
})
const emit = defineEmits(['jump'])

const { t, locale } = useI18n()
const store = useAIThreadStore()
const isOpen = ref(false)

const items = computed(() => store.open[props.assistantId] || [])
const awaiting = computed(() => items.value.filter(isAwaitingTeam).sort((a, b) => a.id - b.id))
const scheduled = computed(() =>
  items.value
    .filter((m) => m.kind === 'schedule')
    .sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at))
)
const groups = computed(() => [
  { key: 'awaiting', labelKey: 'aiThread.open.awaiting', items: awaiting.value },
  { key: 'scheduled', labelKey: 'aiThread.open.scheduled', items: scheduled.value }
])

const buttonLabel = computed(() =>
  awaiting.value.length
    ? `${t('aiThread.open.title')}: ${t('aiThread.pendingCount', awaiting.value.length)}`
    : t('aiThread.open.title')
)

const iconOf = (item) => ({ confirm: IconSend, schedule: IconEventUpcoming })[item.kind] || IconChat
const titleOf = (item) => {
  const contact = threadMeta(item).contact
  const who = contact?.name || contact?.phone || ''
  const kind = kindLabelKey(item) ? t(kindLabelKey(item)) : ''
  return [kind, who].filter(Boolean).join(' · ')
}
const summaryOf = (item) => (item.kind === 'schedule' ? threadMeta(item).subject || quoteText(item) : quoteText(item))
const timeOf = (item) =>
  formatWhen(item.kind === 'schedule' ? item.due_at : item.created_at, { locale: locale.value, t })

function jump (item) {
  isOpen.value = false
  emit('jump', item.uuid)
}

watch(
  () => props.assistantId,
  (id) => id && store.fetchOpen(id),
  { immediate: true }
)
watch(isOpen, (open) => open && store.fetchOpen(props.assistantId))
</script>
