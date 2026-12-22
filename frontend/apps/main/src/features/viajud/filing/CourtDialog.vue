<template>
  <!-- The frame of every act at a court: what will be done, scrolling between a fixed title and the
       button that does it. A click outside does not close it, so what was filled in is not lost. -->
  <Dialog :open="open" @update:open="(value) => !value && close()">
    <DialogContent
      class="flex max-h-[calc(100dvh-2rem)] max-w-3xl flex-col gap-0 overflow-hidden p-0 max-sm:h-dvh max-sm:max-h-dvh max-sm:w-screen max-sm:max-w-none max-sm:rounded-none max-sm:border-0"
      @interact-outside.prevent
      @pointer-down-outside.prevent
    >
      <DialogHeader
        class="shrink-0 border-b border-border px-5 py-4 pr-14 text-left max-sm:pt-[max(1rem,env(safe-area-inset-top))] sm:px-6"
      >
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription :class="{ 'sr-only': !description }">{{
          description || title
        }}</DialogDescription>
      </DialogHeader>
      <div
        ref="body"
        class="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6"
      >
        <NoteBox v-if="loading" tone="progress" role="status">{{ loading }}</NoteBox>
        <NoteBox v-if="error" tone="error">{{ error }}</NoteBox>
        <slot />
      </div>
      <footer
        v-if="$slots.footer"
        class="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6"
      >
        <slot name="footer" />
      </footer>
    </DialogContent>
  </Dialog>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@shared-ui/components/ui/dialog'
import NoteBox from '../components/NoteBox.vue'

defineProps({
  title: { type: String, required: true },
  description: { type: String, default: '' },
  loading: { type: String, default: '' },
  error: { type: String, default: '' }
})
const emit = defineEmits(['close'])

// Opened after mounting, so the dialog library takes the focus and gives it back on closing.
const open = ref(false)
const body = ref(null)
onMounted(() => (open.value = true))
const close = () => {
  open.value = false
  emit('close')
}
// Brings the first error into view, which in a long review may be far from the button.
const showProblem = () =>
  body.value?.querySelector('[role=alert]')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
defineExpose({ showProblem })
</script>
