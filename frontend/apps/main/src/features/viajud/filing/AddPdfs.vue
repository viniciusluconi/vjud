<template>
  <div class="space-y-1.5">
    <input
      ref="input"
      type="file"
      accept=".pdf,application/pdf"
      multiple
      class="sr-only"
      tabindex="-1"
      aria-hidden="true"
      @change="pick"
    />
    <Button
      type="button"
      size="sm"
      variant="outline"
      :disabled="disabled"
      :aria-label="label"
      @click="input.click()"
    >
      <IconAdd aria-hidden="true" />
      {{ t('viajud.filing.addPdfs') }}
    </Button>
    <p class="text-xs text-muted-foreground"><slot /></p>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconAdd from '~icons/material-symbols/note-add-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { useViajudToast } from '../composables/useViajudToast'
import { isPdf } from '../lib/filing'

defineProps({
  label: { type: String, default: undefined },
  disabled: { type: Boolean, default: false }
})
const emit = defineEmits(['add'])
const { t } = useI18n()
const toast = useViajudToast()
const input = ref(null)

const pick = () => {
  const files = [...input.value.files]
  // Cleared so the same file can be picked again after being removed.
  input.value.value = ''
  if (files.some((file) => !isPdf(file))) toast.error(t('viajud.filing.onlyPdf'))
  const pdfs = files.filter(isPdf)
  if (pdfs.length) emit('add', pdfs)
}
</script>
