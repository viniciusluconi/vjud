<template>
  <span>
    <template v-for="(part, index) in parts" :key="index">
      <mark v-if="part.match" :class="markClass">{{ part.text }}</mark>
      <template v-else>{{ part.text }}</template>
    </template>
  </span>
</template>

<script setup>
import { computed } from 'vue'
import { splitHighlight } from './highlight'

const props = defineProps({
  text: { type: String, default: '' },
  term: { type: String, default: '' },
  markClass: { type: String, default: 'bg-warning/30 text-foreground rounded-sm px-0.5' }
})

const parts = computed(() => splitHighlight(props.text, props.term))
</script>
