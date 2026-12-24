<template>
  <!-- WhatsApp Web's "Search messages" drawer: close and title, the field, and the conversation's
       matches, newest first, each with its time over one line of text. A match opens its message. -->
  <div class="flex h-full min-h-0 flex-col bg-card" @keydown.esc.stop="onEscape">
    <header class="flex h-16 shrink-0 items-center gap-2 px-2.5">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        :class="PANEL_HEADER_BUTTON_CLASS"
        :aria-label="t('globals.messages.close')"
        @click="emit('close')"
      >
        <IconClose aria-hidden="true" />
      </Button>
      <h2 class="min-w-0 flex-1 truncate text-base leading-6">
        {{ t('conversation.messageSearch.title') }}
      </h2>
    </header>

    <div class="shrink-0 px-5 pb-1">
      <SearchInput
        ref="searchInput"
        v-model="term"
        :placeholder="t('conversation.messageSearch.title')"
        :clear-label="t('globals.messages.clearSearch')"
        :loading="loading"
        input-class="h-10 rounded-full pl-12 max-lg:h-11 focus-visible:ring-2 focus-visible:ring-primary"
        icon-class="left-4"
      />
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4" aria-live="polite">
      <div v-if="failed" class="flex flex-col items-center gap-3 px-6 pt-16 text-center text-sm text-muted-foreground">
        <p>{{ t('globals.messages.somethingWentWrong') }}</p>
        <Button type="button" variant="outline" size="sm" @click="search()">
          {{ t('globals.terms.tryAgain') }}
        </Button>
      </div>
      <p v-else-if="!trimmedTerm" :class="EMPTY_CLASS">
        {{ t('conversation.messageSearch.hint', { name: conversationStore.currentContactName }) }}
      </p>
      <p v-else-if="searched && results.length === 0" :class="EMPTY_CLASS">
        {{ t('conversation.messageSearch.empty') }}
      </p>
      <ul v-else class="px-2.5 pt-1">
        <li v-for="message in results" :key="message.uuid">
          <button
            type="button"
            class="flex h-[72px] w-full flex-col justify-center gap-0.5 rounded-xl px-[15px] text-left outline-none can-hover:hover:bg-[var(--chat-hover)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            @click="goToMessage(message.uuid)"
          >
            <span class="text-xs leading-4 text-muted-foreground">
              {{ listTime(message.created_at, { now, locale, t }) }}
            </span>
            <span class="flex w-full min-w-0 items-center gap-1 text-sm leading-5 text-muted-foreground">
              <IconLock
                v-if="message.private"
                class="size-4 shrink-0"
                role="img"
                :aria-label="t('globals.terms.privateNote')"
              />
              <!-- Sent by the team: the same arrow as on the conversation list. -->
              <IconReply v-else-if="message.type === 'outgoing'" class="size-3.5 shrink-0" aria-hidden="true" />
              <HighlightedText
                class="min-w-0 truncate"
                :text="matchPreview(message.snippet || message.text_content, searchedTerm)"
                :term="searchedTerm"
                mark-class="bg-transparent font-bold text-primary"
              />
            </span>
          </button>
        </li>
      </ul>
      <div v-if="hasMore && !failed" ref="sentinel" class="flex h-14 items-center justify-center">
        <Spinner v-if="loadingMore" size="sm" variant="muted" :absolute="false" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useIntersectionObserver, useNow, watchDebounced } from '@vueuse/core'
import IconClose from '~icons/material-symbols/close-outline'
import IconLock from '~icons/material-symbols/lock-outline'
import IconReply from '~icons/material-symbols/reply-outline'
import { Button } from '@shared-ui/components/ui/button'
import { Spinner } from '@shared-ui/components/ui/spinner'
import SearchInput from '@shared-ui/components/SearchInput.vue'
import HighlightedText from '@main/features/search/HighlightedText.vue'
import { matchPreview } from '@main/features/search/highlight'
import { listTime } from '@main/features/aiThread/aiThread.js'
import { useConversationStore } from '@main/stores/conversation'
import { useSharedFileOpener } from './useSharedFileOpener'
import { PANEL_HEADER_BUTTON_CLASS } from './panelStyles'
import api from '@main/api'

const PAGE_SIZE = 30
const EMPTY_CLASS = 'px-8 pt-16 text-center text-sm leading-5 text-muted-foreground'

const props = defineProps({
  conversationUuid: { type: String, required: true },
  // Shown as a drawer over the conversation, which closes when a match is opened.
  drawer: { type: Boolean, default: false }
})
const emit = defineEmits(['close'])

const { t, locale } = useI18n()
const conversationStore = useConversationStore()
const { goToMessage } = useSharedFileOpener({ drawer: computed(() => props.drawer) })
const now = useNow({ interval: 60000 })

const searchInput = ref(null)
const sentinel = ref(null)
const term = ref('')
const trimmedTerm = computed(() => term.value.trim())
// The term the shown results answer, so the highlight does not run ahead of them.
const searchedTerm = ref('')
const results = ref([])
const cursor = ref('')
const hasMore = ref(false)
const searched = ref(false)
const loading = ref(false)
const loadingMore = ref(false)
const failed = ref(false)

// Only the latest search may write its answer.
let latest = 0

const fetchPage = async (query, after) => {
  const response = await api.searchMessages({
    query,
    conversation_uuid: props.conversationUuid,
    page_size: PAGE_SIZE,
    ...(after ? { cursor: after } : {})
  })
  return response.data.data
}

const reset = () => {
  latest++
  results.value = []
  cursor.value = ''
  hasMore.value = false
  searched.value = false
  loading.value = false
  loadingMore.value = false
  failed.value = false
}

const search = async () => {
  const query = trimmedTerm.value
  if (!query) return reset()
  const id = ++latest
  loading.value = true
  loadingMore.value = false
  failed.value = false
  try {
    const page = await fetchPage(query)
    if (id !== latest) return
    results.value = page.results || []
    cursor.value = page.next_cursor || ''
    hasMore.value = !!page.has_more
    searchedTerm.value = query
    searched.value = true
  } catch {
    if (id === latest) failed.value = true
  } finally {
    if (id === latest) loading.value = false
  }
}

const loadMore = async () => {
  if (!hasMore.value || loading.value || loadingMore.value || failed.value) return
  const id = latest
  loadingMore.value = true
  try {
    const page = await fetchPage(searchedTerm.value, cursor.value)
    if (id !== latest) return
    results.value = [...results.value, ...(page.results || [])]
    cursor.value = page.next_cursor || ''
    hasMore.value = !!page.has_more
  } catch {
    // The matches already shown stay; a new search starts over.
    if (id === latest) hasMore.value = false
  } finally {
    if (id === latest) loadingMore.value = false
  }
}

// Clearing the field empties the list at once; typing waits for a pause.
watch(trimmedTerm, (value) => {
  if (!value) reset()
})
watchDebounced(trimmedTerm, (value) => value && search(), { debounce: 300 })
useIntersectionObserver(sentinel, ([entry]) => entry?.isIntersecting && loadMore())

const onEscape = () => {
  if (term.value) term.value = ''
  else emit('close')
}

const focus = () => searchInput.value?.input?.$el?.focus?.()
onMounted(focus)
defineExpose({ focus })
</script>
