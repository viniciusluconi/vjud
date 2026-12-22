<script setup>
import { useHelpStore } from '@widget/store/help.js'
import { useWidgetStore } from '@widget/store/widget.js'
import IconSearch from '~icons/material-symbols/search-rounded'
import IconChevronRight from '~icons/material-symbols/chevron-right-rounded'
const help = useHelpStore()
const widget = useWidgetStore()
const open = (article) => {
  help.article = null
  help.query = ''
  help.results = null
  help.collectionPath = []
  help.navigationHistory = []
  help.scrollTop = 0
  help.pendingArticle = article || null
  help.focusSearch = !article
  widget.navigateToHelp()
}
</script>

<template>
  <section class="ld-card p-2">
    <button
      type="button"
      class="flex h-10 w-full items-center justify-between rounded-full bg-muted px-3 text-sm font-semibold text-foreground transition-colors can-hover:hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      @click="open()"
    >
      {{ $t('widget.searchArticles') }}
      <IconSearch class="size-5 text-primary" aria-hidden="true" />
    </button>
    <button
      v-for="article in help.featured"
      :key="article.id"
      type="button"
      class="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm leading-[21px] text-muted-foreground transition-colors can-hover:hover:bg-muted can-hover:hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      @click="open(article)"
    >
      <span class="min-w-0 flex-1">{{ article.title }}</span>
      <IconChevronRight class="size-5 shrink-0 text-primary" aria-hidden="true" />
    </button>
  </section>
</template>
