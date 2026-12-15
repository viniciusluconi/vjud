<template>
  <!-- WhatsApp Business style: "/shortcut" in bold with the message under it. The mousedown guard keeps the editor focused. -->
  <div
    v-if="items.length > 0 || !query"
    class="flex max-h-[min(22rem,var(--suggestion-room,22rem))] w-full min-w-72 flex-col overflow-hidden rounded-[18px] border border-border bg-popover text-popover-foreground shadow-[0_6px_18px_rgb(0_0_0/0.1),0_1px_3px_rgb(0_0_0/0.05)]"
    @mousedown.prevent
  >
    <div class="flex shrink-0 items-center justify-between gap-3 px-4 pb-1 pt-2.5">
      <span id="quick-reply-title" class="text-[13px] font-medium text-muted-foreground">
        {{ $t('quickReply.title') }}
      </span>
      <router-link
        v-if="canManage && items.length > 0"
        :to="{ name: 'macro-list' }"
        class="rounded-full text-[13px] font-medium text-primary hover:underline"
      >
        {{ $t('quickReply.manage') }}
      </router-link>
    </div>

    <div
      v-if="items.length > 0"
      ref="listRef"
      role="listbox"
      aria-labelledby="quick-reply-title"
      class="min-h-0 overflow-y-auto px-1.5 pb-1.5"
    >
      <button
        v-for="(reply, index) in items"
        :key="reply.id"
        type="button"
        role="option"
        :aria-selected="index === selectedIndex"
        class="flex w-full flex-col items-start rounded-xl px-2.5 py-2 text-left"
        :class="
          index === selectedIndex
            ? 'bg-[var(--chat-hover)]'
            : 'can-hover:hover:bg-[var(--chat-hover)]'
        "
        @click="selectItem(index)"
      >
        <span class="max-w-full truncate text-[15px] font-semibold leading-5 text-foreground">
          /{{ shortcutName(reply) }}
        </span>
        <span class="min-h-5 max-w-full truncate text-sm leading-5 text-muted-foreground">
          {{ preview(reply) }}
        </span>
      </button>
    </div>

    <div v-else class="px-4 pb-4">
      <p class="text-sm text-foreground">{{ $t('quickReply.empty') }}</p>
      <p class="mt-0.5 text-sm text-muted-foreground">{{ $t('quickReply.emptyHelp') }}</p>
      <router-link
        v-if="canManage"
        :to="{ name: 'new-macro' }"
        class="mt-3 inline-flex h-9 items-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
      >
        {{ $t('quickReply.create') }}
      </router-link>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { getTextFromHTML } from '@shared-ui/utils/string'
import { useMacroStore } from '@main/stores/macro'
import { useUserStore } from '@main/stores/user'
import { permissions as perms } from '@main/constants/permissions.js'
import { shortcutName } from '@main/features/conversation/quickReplies'

const props = defineProps({
  items: { type: Array, default: () => [] },
  command: { type: Function, required: true },
  query: { type: String, default: '' }
})

const macroStore = useMacroStore()
const userStore = useUserStore()
const canManage = computed(() => userStore.can(perms.MACROS_MANAGE))
const selectedIndex = ref(0)
const listRef = ref(null)

// Line and paragraph breaks become spaces, so a reply of several lines previews as one.
const preview = (reply) => {
  const html = macroStore.macroContents[reply.id]
  if (!html) return ''
  return getTextFromHTML(html.replace(/<\/(p|div|li|h[1-6]|blockquote)>|<br\s*\/?>/gi, ' ')).replace(/\s+/g, ' ')
}

const selectItem = (index) => props.items[index] && props.command(props.items[index])

// The messages are not in the search results, so each is fetched once and kept by the macro store.
watch(
  () => props.items,
  (items) => {
    selectedIndex.value = 0
    for (const reply of items) macroStore.fetchMacroContent(reply.id).catch(() => {})
  },
  { immediate: true }
)

watch(selectedIndex, (index) =>
  nextTick(() => listRef.value?.children[index]?.scrollIntoView({ block: 'nearest' }))
)

defineExpose({
  onKeyDown: ({ event }) => {
    if (!props.items.length) return false
    if (event.key === 'ArrowUp') {
      selectedIndex.value = (selectedIndex.value + props.items.length - 1) % props.items.length
    } else if (event.key === 'ArrowDown') {
      selectedIndex.value = (selectedIndex.value + 1) % props.items.length
    } else if (
      (event.key === 'Enter' || event.key === 'Tab') &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !event.shiftKey
    ) {
      selectItem(selectedIndex.value)
    } else {
      return false
    }
    return true
  }
})
</script>
