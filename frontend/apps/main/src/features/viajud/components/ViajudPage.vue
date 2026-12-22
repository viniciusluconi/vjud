<template>
  <div class="flex h-full min-h-0 flex-col">
    <ViajudPageHeader :title="title" :back="back" :back-label="backLabel" @back="$emit('back')">
      <template #title><slot name="title" /></template>
      <template #actions><slot name="actions" /></template>
    </ViajudPageHeader>
    <div
      ref="scroller"
      class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 md:px-6"
      :class="contentClass"
    >
      <slot />
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import ViajudPageHeader from './ViajudPageHeader.vue'

defineProps({
  title: { type: String, required: true },
  back: { type: Boolean, default: false },
  backLabel: { type: String, default: '' },
  contentClass: { type: String, default: '' }
})
defineEmits(['back'])

const scroller = ref(null)
defineExpose({ scroller })
</script>
