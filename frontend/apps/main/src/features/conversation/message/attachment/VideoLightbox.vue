<template>
  <Teleport to="body">
    <div
      v-if="modelValue"
      class="fixed inset-0 z-[9999] flex items-center justify-center bg-black/90 p-4 sm:p-10"
      role="dialog"
      aria-modal="true"
      @click.self="close"
    >
      <video
        :src="url"
        class="max-h-full max-w-full rounded-md bg-black"
        controls
        autoplay
        playsinline
      />
      <button
        type="button"
        class="absolute right-3 top-3 rounded-full p-2 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
        :aria-label="t('globals.messages.close')"
        @click="close"
      >
        <X class="size-6" />
      </button>
    </div>
  </Teleport>
</template>

<script setup>
import { onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { X } from 'lucide-vue-next'

const props = defineProps({
  modelValue: { type: Boolean, required: true },
  url: { type: String, default: '' }
})
const emit = defineEmits(['update:modelValue'])
const { t } = useI18n()

const close = () => emit('update:modelValue', false)

// Capture phase, so the conversation's own shortcuts never see this Escape.
const onKeydown = (event) => {
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.stopPropagation()
  close()
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) document.addEventListener('keydown', onKeydown, true)
    else document.removeEventListener('keydown', onKeydown, true)
  }
)

onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown, true))
</script>
