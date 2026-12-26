<template>
  <div>
    <input
      ref="input"
      type="file"
      accept="application/pdf,.pdf"
      class="sr-only"
      tabindex="-1"
      aria-hidden="true"
      @change="pick"
    />
    <div
      v-if="modelValue"
      class="flex items-center gap-2 rounded-lg border border-border py-1.5 pl-3 pr-1.5"
    >
      <IconPdf class="size-5 shrink-0 text-muted-foreground" />
      <span class="min-w-0 flex-1 truncate text-sm">{{ modelValue.filename }}</span>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        :disabled="disabled"
        :aria-label="$t('globals.messages.delete')"
        @click="$emit('update:modelValue', null)"
      >
        <IconClose />
      </Button>
    </div>
    <Button
      v-else
      type="button"
      variant="outline"
      :is-loading="uploading"
      :disabled="disabled || uploading"
      @click="input.click()"
    >
      <IconAttach />
      {{ $t('globals.messages.attachFile') }} (PDF)
    </Button>
  </div>
</template>

<script setup>
import { onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconAttach from '~icons/material-symbols/attach-file-rounded'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconPdf from '~icons/material-symbols/picture-as-pdf-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { useEmitter } from '@main/composables/useEmitter'
import { useFileUpload } from '@main/composables/useFileUpload'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'

// The value is the uploaded media record, or null.
defineProps({
  modelValue: { type: Object, default: null },
  disabled: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue'])

const { t } = useI18n()
const emitter = useEmitter()
const { upload } = useFileUpload({ linkedModel: 'messages' })
const input = ref(null)
const uploading = ref(false)
let unmounted = false
onBeforeUnmount(() => (unmounted = true))

const pick = async (event) => {
  const file = event.target.files?.[0]
  // Cleared so picking the same file again still fires a change.
  event.target.value = ''
  if (!file) return
  if (file.type !== 'application/pdf') {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: t('media.fileTypeNotAllowed')
    })
    return
  }
  uploading.value = true
  const media = await upload(file)
  uploading.value = false
  if (media && !unmounted) emit('update:modelValue', media)
}
</script>
