<template>
  <ul
    v-if="shown.length"
    class="list-disc space-y-1.5 pl-5 text-sm leading-relaxed [overflow-wrap:anywhere]"
  >
    <li v-for="(text, index) in shown" :key="index">{{ text }}</li>
  </ul>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({ items: { type: Array, default: () => [] } })
const shown = computed(() => (props.items || []).filter((text) => String(text).trim()))
</script>
