<template>
  <ul class="divide-y divide-border/60">
    <li
      v-for="file in files"
      :key="file.caminho"
      class="flex items-center gap-2.5 py-2 first:pt-0 last:pb-0"
    >
      <DocumentIcon class="shrink-0" :name="file.nome" />
      <span class="min-w-0 flex-1">
        <span class="block truncate text-sm font-semibold">{{ label(file) }}</span>
        <span class="block truncate text-xs text-muted-foreground" :title="file.nome">{{
          file.nome
        }}</span>
      </span>
      <Button
        v-if="canPreview(file.nome)"
        size="icon-sm"
        variant="ghost"
        :title="t('viajud.action.open')"
        :aria-label="`${t('viajud.action.open')} · ${label(file)}`"
        @click="openFile(viewerFile(file))"
      >
        <IconView aria-hidden="true" />
      </Button>
      <Button
        as="a"
        size="icon-sm"
        variant="ghost"
        :href="fileUrl(file.caminho)"
        :download="file.nome"
        :title="t('viajud.action.download')"
        :aria-label="`${t('viajud.action.download')} · ${label(file)}`"
      >
        <IconDownload aria-hidden="true" />
      </Button>
    </li>
  </ul>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import IconView from '~icons/material-symbols/visibility-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { fileUrl } from '@main/api/viajud'
import { useViajudActions } from '../composables/useViajudActions'
import { canPreview, fileLabelKey, viewerFile } from '../lib/files'
import DocumentIcon from './FileTypeIcon.vue'

defineProps({
  // [{ tipo, nome, caminho, rotulo? }]
  files: { type: Array, required: true }
})
const { t } = useI18n()
const { openFile } = useViajudActions()
const label = (file) => {
  const key = fileLabelKey(file)
  return key ? t(key) : file.rotulo || t('globals.terms.file')
}
</script>
