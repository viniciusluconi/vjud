<template>
  <button
    type="button"
    class="inline-flex max-w-full items-center gap-1.5 rounded-sm text-left text-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
    :title="t('viajud.filing.review')"
    @click="$emit('open')"
  >
    <IconPdf class="size-4 shrink-0 text-destructive" aria-hidden="true" />
    <span class="min-w-0 [overflow-wrap:anywhere]">{{ name }}</span>
  </button>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import IconPdf from '~icons/material-symbols/picture-as-pdf-outline-rounded'

defineProps({ name: { type: String, required: true } })
defineEmits(['open'])
const { t } = useI18n()
</script>
