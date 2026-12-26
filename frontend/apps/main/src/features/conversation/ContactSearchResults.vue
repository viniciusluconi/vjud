<template>
  <div
    v-if="results.length"
    @mousedown.prevent
    :class="[MENU_SURFACE, 'absolute mt-1 w-full p-1']"
  >
    <ul class="max-h-60 overflow-y-auto" role="listbox">
      <li
        v-for="(contact, index) in results"
        :key="contact.id"
        @click="emit('select', contact)"
        role="option"
        :aria-selected="index === highlightedIndex"
        class="relative flex min-h-9 cursor-pointer select-none items-center rounded-lg px-[11px] py-1.5 text-sm outline-none"
        :class="
          index === highlightedIndex
            ? 'bg-[var(--chat-hover)]'
            : 'can-hover:hover:bg-[var(--chat-hover)]'
        "
      >
        <slot :contact="contact" />
      </li>
    </ul>
  </div>
</template>

<script setup>
import { MENU_SURFACE } from '@shared-ui/lib/surfaces'

defineProps({
  results: { type: Array, required: true },
  highlightedIndex: { type: Number, required: true }
})
const emit = defineEmits(['select'])
</script>
