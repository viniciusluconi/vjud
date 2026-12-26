<template>
  <ul class="-mx-2 text-sm">
    <li v-for="(document, index) in documents" :key="index" :title="document.motivo || undefined">
      <component
        :is="document.arquivo ? 'button' : 'div'"
        :type="document.arquivo ? 'button' : undefined"
        class="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left"
        :class="
          document.arquivo &&
          'outline-none transition-colors hover:bg-[var(--chat-hover)] focus-visible:ring-2 focus-visible:ring-ring'
        "
        @click="open(document)"
      >
        <IconDocument class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span class="min-w-0 flex-1">
          <span class="[overflow-wrap:anywhere]">{{ nameOf(document) }}</span>
          <span v-if="document.data" class="ml-2 whitespace-nowrap text-xs text-muted-foreground">{{
            document.data
          }}</span>
        </span>
        <ToneBadge v-if="document.sem_texto" tone="attention">{{
          t('viajud.files.noText')
        }}</ToneBadge>
        <ToneBadge v-else-if="document.ocr" tone="plain">{{ t('viajud.files.scanned') }}</ToneBadge>
      </component>
    </li>
  </ul>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import IconDocument from '~icons/material-symbols/description-outline-rounded'
import { documentUrl } from '@main/api/viajud'
import ToneBadge from '../components/ToneBadge.vue'
import { useViajudActions } from '../composables/useViajudActions'
import { fileExtension } from '../lib/text'

const props = defineProps({
  caseId: { type: Number, required: true },
  documents: { type: Array, required: true }
})
const { t } = useI18n()
const { openFile } = useViajudActions()
const nameOf = (document) => [document.ref, document.rotulo].filter(Boolean).join(' · ')

const open = (document) => {
  if (!document.arquivo) return
  const url = documentUrl(props.caseId, document.arquivo)
  openFile({
    name: `${nameOf(document)}.${fileExtension(document.arquivo)}`,
    url,
    downloadUrl: url
  })
}
</script>
