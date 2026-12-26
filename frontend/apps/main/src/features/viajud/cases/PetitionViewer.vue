<template>
  <!-- The petition covers the window, as its tab opens, or sits in the page beside the adjustments. It is
       the same viewer in both, so the file is not read again and the reader keeps the place. -->
  <div class="h-[75dvh] lg:h-[calc(100dvh-17rem)] lg:min-h-[32rem]">
    <section
      ref="root"
      class="flex flex-col overflow-hidden outline-none"
      :class="
        expanded
          ? 'fixed inset-0 z-50 bg-background text-foreground'
          : 'relative size-full rounded-lg border border-border'
      "
      :role="expanded ? 'dialog' : undefined"
      :aria-modal="expanded || undefined"
      :aria-label="file.name"
      tabindex="-1"
    >
      <header
        v-if="expanded"
        class="flex min-h-14 shrink-0 items-center gap-2 border-b border-border px-3 pt-[env(safe-area-inset-top)] sm:px-4"
      >
        <p class="min-w-0 flex-1 truncate text-sm font-semibold leading-5">{{ file.name }}</p>
        <Button
          as="a"
          variant="ghost"
          size="icon"
          :href="file.downloadUrl"
          :download="file.name"
          :aria-label="t('viajud.action.download')"
          :title="t('viajud.action.download')"
        >
          <IconDownload aria-hidden="true" />
        </Button>
        <Button variant="outline" @click="expanded = false">
          <IconCollapse aria-hidden="true" />
          {{ t('globals.terms.collapse') }}
        </Button>
      </header>
      <FilePane class="min-h-0 flex-1" :file="file" />
      <Button
        v-if="!expanded"
        variant="ghost"
        size="icon"
        class="absolute right-6 top-6 z-10 bg-[var(--chat-composer)] text-muted-foreground shadow-float"
        :aria-label="t('globals.terms.expand')"
        :title="t('globals.terms.expand')"
        @click="expanded = true"
      >
        <IconExpand aria-hidden="true" />
      </Button>
    </section>
  </div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import IconCollapse from '~icons/material-symbols/close-fullscreen-outline-rounded'
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import IconExpand from '~icons/material-symbols/open-in-full-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import FilePane from '../components/FilePane.vue'

defineProps({
  // { url, name, downloadUrl }
  file: { type: Object, required: true }
})
const expanded = defineModel('expanded', { type: Boolean, default: false })

const { t } = useI18n()
const root = ref(null)

// The pages take the focus, so the arrow and page keys scroll them. It waits for the click that led here,
// which focuses what was clicked: the tab, or a button that leaves the screen.
const focusPages = () =>
  setTimeout(() =>
    (root.value?.querySelector('.pdf-document') || root.value)?.focus({ preventScroll: true })
  )
onMounted(() => expanded.value && focusPages())
watch(expanded, focusPages)

// Escape folds it, unless it is meant for something open over it, such as the command palette.
useEventListener(document, 'keydown', (event) => {
  if (event.key !== 'Escape' || !expanded.value) return
  const dialog = event.target.closest?.('[role=dialog]')
  if (!dialog || dialog === root.value) expanded.value = false
})
</script>
