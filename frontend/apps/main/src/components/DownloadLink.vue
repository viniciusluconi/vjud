<template>
  <a
    :href="downloadUrl(url)"
    :title="t('globals.terms.download')"
    :aria-label="t('globals.terms.download')"
    class="inline-flex items-center justify-center p-1 rounded-full text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
    @click.stop
  >
    <IconDownload :style="{ width: `${size}px`, height: `${size}px` }" />
  </a>
</template>

<script setup>
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import { useI18n } from 'vue-i18n'
import { downloadUrl } from '@shared-ui/utils/file'

defineProps({
  url: { type: String, required: true },
  size: { type: Number, default: 16 }
})

const { t } = useI18n()
</script>
