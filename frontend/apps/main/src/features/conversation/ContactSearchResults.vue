<template>
  <div
    v-if="results.length"
    @mousedown.prevent
    class="absolute w-full z-50 mt-1 rounded-[18px] border bg-popover p-1.5 text-popover-foreground shadow-[0_6px_18px_rgb(0_0_0/0.1),0_1px_3px_rgb(0_0_0/0.05)]"
  >
    <ul class="max-h-60 overflow-y-auto" role="listbox">
      <li
        v-for="(contact, index) in results"
        :key="contact.id"
        @click="emit('select', contact)"
        role="option"
        :aria-selected="index === highlightedIndex"
        class="relative flex min-h-9 cursor-pointer select-none items-center rounded-xl px-2.5 py-1.5 text-sm outline-none"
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
defineProps({
  results: { type: Array, required: true },
  highlightedIndex: { type: Number, required: true }
})
const emit = defineEmits(['select'])
</script>
