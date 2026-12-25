<template>
  <!-- Messages found by a search, or the ones with a star: each with its time over a line of its text.
       The box stays above what scrolls, which would cut its outline. -->
  <div v-if="search" class="shrink-0 px-5 pb-1">
    <SearchInput
      ref="searchEl"
      v-model="term"
      :placeholder="t('conversation.messageSearch.title')"
      :clear-label="t('globals.messages.clearSearch')"
      :loading="loading"
      input-class="h-10 rounded-full pl-12 max-lg:h-11 focus-visible:ring-2 focus-visible:ring-primary"
      icon-class="left-4"
    />
  </div>
  <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
    <p v-if="notice" class="px-8 pt-16 text-center text-sm leading-5 text-muted-foreground" aria-live="polite">{{ notice }}</p>
    <ul v-else class="px-2.5 pt-1">
      <li v-for="message in found" :key="message.uuid">
        <button
          type="button"
          class="flex h-[72px] w-full flex-col justify-center gap-0.5 rounded-xl px-[15px] text-left outline-none can-hover:hover:bg-[var(--chat-hover)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          @click="emit('open', message.uuid)"
        >
          <span class="text-xs leading-4 text-muted-foreground">
            {{ isMine(message) ? t('globals.terms.you') : t('juno.name') }} • {{ listTime(message.created_at, { locale, t }) }}
          </span>
          <HighlightedText
            class="w-full truncate text-sm leading-5 text-muted-foreground"
            :text="matchPreview(lineOf(message), searched)"
            :term="searched"
            mark-class="bg-transparent font-bold text-primary"
          />
        </button>
      </li>
    </ul>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { watchDebounced } from '@vueuse/core'
import SearchInput from '@shared-ui/components/SearchInput.vue'
import api from '@main/api'
import { listTime } from '@main/features/aiThread/aiThread.js'
import HighlightedText from '@main/features/search/HighlightedText.vue'
import { matchPreview } from '@main/features/search/highlight'
import { isMine, plainAnswer, previewText } from './junoMessages'

const STARRED_SHOWN = 100

const props = defineProps({
  // Finds what is typed. Without it, lists the messages with a star.
  search: { type: Boolean, default: false }
})
const emit = defineEmits(['open'])
const { t, locale } = useI18n()

const searchEl = ref(null)
const term = ref('')
const searched = ref('')
const found = ref([])
const loading = ref(false)
const failed = ref(false)

let latest = 0
const fetchMessages = async () => {
  const id = ++latest
  const query = term.value.trim()
  if (props.search && !query) {
    found.value = []
    searched.value = ''
    loading.value = false
    return
  }
  loading.value = true
  failed.value = false
  try {
    const { data } = props.search
      ? await api.searchJunoMessages(query)
      : await api.getJunoMessages({ starred: true, limit: STARRED_SHOWN })
    if (id !== latest) return
    found.value = props.search ? data.data || [] : (data.data.messages || []).reverse()
    searched.value = query
  } catch {
    if (id === latest) failed.value = true
  } finally {
    if (id === latest) loading.value = false
  }
}
watchDebounced(term, fetchMessages, { debounce: 300 })
onMounted(() => (props.search ? searchEl.value?.input?.$el?.focus?.() : fetchMessages()))

const lineOf = (message) => (isMine(message) ? previewText(message, t) : plainAnswer(message.content))

const notice = computed(() => {
  if (failed.value) return t('globals.messages.somethingWentWrong')
  if (found.value.length || loading.value) return ''
  if (!props.search) return t('juno.noStarred')
  return searched.value ? t('conversation.messageSearch.empty') : t('conversation.messageSearch.hint', { name: t('juno.name') })
})
</script>
