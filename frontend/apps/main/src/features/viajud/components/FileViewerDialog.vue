<template>
  <!-- A file over the whole window, read with the same viewers as the files of a chat. Drawn anew for
       each file, so it lands over the dialog it was opened from. -->
  <Dialog :key="turn" :open="Boolean(file)" @update:open="(value) => !value && (file = null)">
    <DialogContent
      class="flex h-dvh max-h-dvh w-screen max-w-none flex-col gap-0 rounded-none border-0 bg-background p-0"
      hide-close-button
      @open-auto-focus.prevent
    >
      <header
        class="flex min-h-14 shrink-0 items-center gap-2 border-b border-border px-3 pt-[env(safe-area-inset-top)] sm:px-4"
      >
        <DialogTitle class="min-w-0 flex-1 truncate text-sm font-semibold leading-5">
          {{ file?.name }}
        </DialogTitle>
        <DialogDescription class="sr-only">{{ t('viajud.viewer.description') }}</DialogDescription>
        <Button
          v-if="file?.downloadUrl"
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
        <DialogClose as-child>
          <Button variant="ghost" size="icon" :aria-label="t('globals.messages.close')">
            <IconClose aria-hidden="true" />
          </Button>
        </DialogClose>
      </header>
      <FilePane
        v-if="file"
        :key="file.url"
        class="min-h-0 flex-1"
        :file="file"
        @escape="file = null"
        @outside="file = null"
      />
    </DialogContent>
  </Dialog>
</template>

<script setup>
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle
} from '@shared-ui/components/ui/dialog'
import FilePane from './FilePane.vue'

// { url, name, downloadUrl? }
const file = defineModel({ type: Object, default: null })
const { t } = useI18n()
const turn = ref(0)
watch(file, (value) => value && turn.value++, { immediate: true })
</script>
