<script setup>
import { computed, ref, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import IconArrowBack from '~icons/material-symbols/arrow-back-outline-rounded'
import IconCloseFullscreen from '~icons/material-symbols/close-fullscreen-outline-rounded'
import IconOpenInFull from '~icons/material-symbols/open-in-full-outline-rounded'
import IconUnknownDocument from '~icons/material-symbols/unknown-document-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import SearchInput from '@shared-ui/components/SearchInput.vue'
import { useHelpStore } from '@widget/store/help.js'
import { useWidgetStore } from '@widget/store/widget.js'
import HelpCollectionList from '@shared-ui/components/HelpCollectionList.vue'
import ArticleReader from '@widget/components/ArticleReader.vue'
import CloseWidgetButton from '@widget/components/CloseWidgetButton.vue'
import StartConversationButton from '@widget/components/StartConversationButton.vue'
import { Spinner } from '@shared-ui/components/ui/spinner'
import api from '@widget/api/index.js'

const help = useHelpStore()
const widget = useWidgetStore()
const { t } = useI18n()
let mounted = true
onUnmounted(() => {
  mounted = false
})
const valid = (identity) => mounted && identity === help.identity
const busy = ref(false)
const searching = ref(false)
const error = ref('')
const scroller = ref(null)
const backButton = ref(null)
const searchInput = ref(null)
const articleHistory = ref([])
const originArticleID = ref(null)
watch(
  () => help.identity,
  () => {
    busy.value = false
    searching.value = false
    error.value = ''
    articleHistory.value = []
    originArticleID.value = null
  }
)
const currentCollection = computed(() => help.collectionPath.at(-1))
const collections = computed(() => currentCollection.value?.children || help.data?.tree || [])
const items = computed(() => help.results ?? currentCollection.value?.articles ?? [])
const canExpand = computed(() => !!help.article && !widget.isMobileFullScreen)
const toggleExpand = () => {
  widget.toggleExpand()
  help.setExpandArticles(widget.isExpanded)
}
const runSearch = useDebounceFn(() => search(), 300)
watch(
  () => help.query,
  (query) => {
    if (!query.trim()) {
      help.results = null
      return
    }
    runSearch()
  }
)

const retry = () => {
  error.value = ''
  help.load()
}
const search = async () => {
  const query = help.query.trim()
  if (!query) {
    help.results = null
    return
  }
  searching.value = true
  error.value = ''
  const identity = help.identity
  try {
    const response = await api.searchHelp(query, help.data.locale)
    if (!valid(identity) || help.query.trim() !== query) return
    help.results = response.data.data || []
  } catch {
    if (valid(identity) && help.query.trim() === query)
      error.value = t('globals.messages.helpLoadError')
  } finally {
    if (valid(identity)) searching.value = false
  }
}
const openArticle = async ({ id, slug, locale: articleLocale }) => {
  if (busy.value) return
  busy.value = true
  error.value = ''
  const identity = help.identity
  try {
    const response = await api.getHelpArticle(slug, articleLocale || help.data.locale)
    if (!valid(identity)) return
    if (help.article) articleHistory.value.push(help.article)
    else {
      help.scrollTop = scroller.value?.scrollTop || 0
      originArticleID.value = id
      if (help.expandArticles && !widget.isMobileFullScreen) widget.expandWidget()
    }
    help.article = response.data.data
    await nextTick()
    backButton.value?.focus()
  } catch {
    if (valid(identity)) error.value = t('globals.messages.helpLoadError')
  } finally {
    if (valid(identity)) busy.value = false
  }
}
const openCollection = async (collection) => {
  help.navigationHistory.push({ top: help.scrollTop, id: collection.id })
  help.collectionPath.push(collection)
  help.scrollTop = 0
  await nextTick()
  if (scroller.value) scroller.value.scrollTop = 0
  backButton.value?.focus()
}
const back = async () => {
  let selector
  if (help.article) {
    help.article = articleHistory.value.pop() || null
    if (!help.article) {
      selector = `[data-help-article="${originArticleID.value}"]`
      if (widget.isExpanded) widget.collapseWidget()
    }
  } else if (help.results !== null) {
    help.results = null
  } else {
    help.collectionPath.pop()
    const previous = help.navigationHistory.pop()
    help.scrollTop = previous?.top || 0
    selector = `[data-help-collection="${previous?.id}"]`
  }
  await nextTick()
  if (scroller.value) {
    scroller.value.scrollTop = help.scrollTop
    if (selector) scroller.value.querySelector(selector)?.focus({ preventScroll: true })
  }
}
onMounted(async () => {
  if (!help.data && !help.loading) await help.load()
  if (scroller.value) scroller.value.scrollTop = help.scrollTop
  if (help.article && help.expandArticles && !widget.isMobileFullScreen) widget.expandWidget()
  if (help.pendingArticle && mounted) {
    const article = help.pendingArticle
    help.pendingArticle = null
    await openArticle(article)
  }
  if (help.focusSearch && mounted) {
    help.focusSearch = false
    await nextTick()
    requestAnimationFrame(() => searchInput.value?.input?.$el?.focus())
  }
})
</script>

<template>
  <div class="flex flex-col h-full">
    <header
      class="relative shrink-0 px-[13px] py-2"
      :class="{ 'border-b border-border': help.article }"
    >
      <div class="flex h-9 items-center justify-center">
        <button
          v-if="help.article || currentCollection || help.results !== null"
          ref="backButton"
          type="button"
          class="ld-icon-button absolute left-[13px] top-2 text-muted-foreground hover:text-foreground"
          :aria-label="t('globals.messages.goBack')"
          @click="back"
        >
          <IconArrowBack aria-hidden="true" />
        </button>
        <h1 v-if="!help.article" class="text-lg font-semibold leading-none text-foreground">
          {{ t('globals.terms.help') }}
        </h1>
        <button
          v-if="canExpand"
          type="button"
          class="ld-icon-button absolute right-[53px] top-2 text-muted-foreground hover:text-foreground"
          :aria-label="widget.isExpanded ? t('globals.terms.collapse') : t('globals.terms.expand')"
          @click="toggleExpand"
        >
          <IconCloseFullscreen v-if="widget.isExpanded" aria-hidden="true" />
          <IconOpenInFull v-else aria-hidden="true" />
        </button>
        <CloseWidgetButton class="absolute right-[13px] top-2" />
      </div>
    </header>
    <div class="relative flex flex-col flex-1 min-h-0">
      <div
        v-if="help.loading || busy"
        class="absolute inset-0 bg-background/80 backdrop-blur-sm z-10"
        role="status"
      >
        <Spinner size="md" absolute />
      </div>
      <div v-if="error || help.failed" role="alert" class="p-4 text-sm">
        <p>{{ error || t('globals.messages.helpLoadError') }}</p>
        <Button type="button" variant="outline" class="mt-2" @click="retry">{{
          t('globals.terms.tryAgain')
        }}</Button>
      </div>
      <template v-if="help.article">
        <div class="flex-1 min-h-0 overflow-auto">
          <ArticleReader :article="help.article" :base-url="help.data.url" />
        </div>
      </template>
      <template v-else>
        <form class="shrink-0 border-b border-border px-[13px] pb-2.5" @submit.prevent="search">
          <SearchInput
            input-class="h-[42px] rounded-xl border-0 bg-muted shadow-none text-sm focus-visible:ring-1 focus-visible:ring-ring"
            ref="searchInput"
            v-model="help.query"
            :placeholder="t('widget.searchArticles')"
            :clear-label="t('globals.messages.clearSearch')"
            :loading="searching"
          />
        </form>
        <div
          ref="scroller"
          class="flex-1 min-h-0 overflow-auto"
          @scroll="help.scrollTop = $event.target.scrollTop"
        >
          <HelpCollectionList
            :collection="currentCollection"
            :collections="collections"
            :articles="items"
            :searching="help.results !== null"
            @collection="openCollection"
            @article="openArticle"
          />
          <div
            v-if="help.results?.length === 0"
            role="status"
            class="flex flex-col items-center justify-center px-4 py-12 text-center"
          >
            <IconUnknownDocument class="w-10 h-10 text-muted-foreground mb-4" aria-hidden="true" />
            <p class="text-sm text-muted-foreground">
              {{ t('globals.messages.noResultsFor', { query: help.query.trim() }) }}
            </p>
            <StartConversationButton class="mt-4" />
          </div>
        </div>
      </template>
    </div>
  </div>
</template>
