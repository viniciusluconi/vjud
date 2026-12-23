<template>
  <div class="relative min-h-0 bg-muted">
    <div v-if="failed" class="flex size-full items-center justify-center p-4" v-on="besideFile">
      <EmptyState :icon="IconUnavailable" :title="t('conversation.document.previewUnavailable')">
        <Button v-if="file.downloadUrl" as="a" :href="file.downloadUrl" :download="file.name">
          <IconDownload aria-hidden="true" />
          {{ t('viajud.action.download') }}
        </Button>
      </EmptyState>
    </div>
    <PdfDocument
      v-else-if="kind === 'pdf'"
      :src="file.url"
      :label="file.name"
      @failed="failed = true"
      @outside="emit('outside')"
    />
    <DocxDocument
      v-else-if="kind === 'docx'"
      :src="file.url"
      :label="file.name"
      @failed="failed = true"
      @escape="emit('escape')"
      @outside="emit('outside')"
    />
    <div
      v-else
      class="absolute inset-0 overflow-auto p-4 sm:p-6"
      tabindex="0"
      :aria-label="file.name"
      v-on="besideFile"
    >
      <Spinner v-if="text === null" />
      <pre
        v-else
        class="mx-auto max-w-4xl whitespace-pre-wrap rounded-lg border border-border bg-card p-4 font-sans text-sm leading-relaxed [overflow-wrap:anywhere] sm:p-6"
        >{{ text }}</pre>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import IconUnavailable from '~icons/material-symbols/scan-delete-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { Spinner } from '@shared-ui/components/ui/spinner'
import { clickBeside } from '@main/features/conversation/document/clickBeside'
import DocxDocument from '@main/features/conversation/document/DocxDocument.vue'
import PdfDocument from '@main/features/conversation/document/PdfDocument.vue'
import { fileExtension } from '../lib/text'
import EmptyState from './EmptyState.vue'

const props = defineProps({
  // { url, name, downloadUrl? }; the name's extension says how to read it.
  file: { type: Object, required: true }
})
// outside: a click on the grey around the file.
const emit = defineEmits(['escape', 'outside'])
const besideFile = clickBeside(() => emit('outside'))

const { t } = useI18n()
const failed = ref(false)
const text = ref(null)
const kind = computed(() => {
  const extension = fileExtension(props.file.name)
  if (['pdf', 'docx'].includes(extension)) return extension
  return ['txt', 'md'].includes(extension) ? 'text' : 'other'
})

onMounted(async () => {
  if (kind.value === 'other') failed.value = true
  if (kind.value !== 'text') return
  try {
    const response = await fetch(props.file.url, { credentials: 'same-origin' })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    text.value = await response.text()
  } catch {
    failed.value = true
  }
})
</script>
