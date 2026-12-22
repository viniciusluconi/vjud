<template>
  <!-- An image URL field with an upload button inside it, on the right: type or paste a link, or
       send a picture and get its public link in the field. -->
  <div class="relative">
    <Input
      v-bind="$attrs"
      :model-value="modelValue"
      type="url"
      class="pr-11"
      @update:model-value="emit('update:modelValue', $event)"
    />
    <Tooltip>
      <TooltipTrigger as-child>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          class="absolute right-1 top-1/2 -translate-y-1/2 text-muted-foreground hover:bg-[var(--chat-hover)] hover:text-foreground"
          :disabled="uploading || disabled"
          :aria-label="t('globals.messages.uploadImage')"
          @click="fileInput?.click()"
        >
          <IconProgressActivity v-if="uploading" class="animate-spin" aria-hidden="true" />
          <IconUpload v-else aria-hidden="true" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{{ t('globals.messages.uploadImage') }}</TooltipContent>
    </Tooltip>
    <input
      ref="fileInput"
      type="file"
      class="hidden"
      :accept="ACCEPT"
      tabindex="-1"
      aria-hidden="true"
      @change="onFile"
    />
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '@/api'
import { useAppSettingsStore } from '@/stores/appSettings'
import { useEmitter } from '@/composables/useEmitter'
import { EMITTER_EVENTS } from '@/constants/emitterEvents'
import { handleHTTPError } from '@shared-ui/utils/http'
import { Input } from '@shared-ui/components/ui/input'
import { Button } from '@shared-ui/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import IconUpload from '~icons/material-symbols/upload-rounded'
import IconProgressActivity from '~icons/material-symbols/progress-activity'

defineOptions({ inheritAttrs: false })

// The picture types the server accepts for logos, favicons and banners.
const ACCEPT = '.svg,.png,.jpg,.jpeg,.gif,.webp,.ico,image/svg+xml,image/png,image/jpeg,image/gif,image/webp,image/x-icon'

const props = defineProps({
  modelValue: { type: String, default: '' },
  disabled: { type: Boolean, default: false }
})
// 'uploaded' follows the new value, for forms that save on change rather than on every keystroke.
const emit = defineEmits(['update:modelValue', 'uploaded'])
const { t } = useI18n()
const emitter = useEmitter()
const appSettingsStore = useAppSettingsStore()
const fileInput = ref(null)
const uploading = ref(false)

// Absolute, so the link also works where it is used outside this app (the chat widget, e-mails).
const publicUrl = (uuid) => {
  const root = (appSettingsStore.settings?.['app.root_url'] || window.location.origin).replace(/\/+$/, '')
  return `${root}/uploads/${uuid}`
}

const onFile = async (event) => {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file || props.disabled) return
  uploading.value = true
  try {
    const resp = await api.uploadMedia({ files: file, inline: true, linked_model: 'branding' })
    emit('update:modelValue', publicUrl(resp.data.data.uuid))
    emit('uploaded')
  } catch (error) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(error).message
    })
  } finally {
    uploading.value = false
  }
}
</script>
