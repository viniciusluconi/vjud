<template>
  <!-- What goes before the text of a message in a list: how far it got and the kind of its file. -->
  <component
    :is="sign.icon"
    v-for="(sign, index) in signs"
    :key="index"
    :class="['shrink-0', sign.class]"
    :role="sign.label ? 'img' : undefined"
    :aria-label="sign.label"
    :aria-hidden="sign.label ? undefined : true"
  />
</template>

<script setup>
defineProps({
  // As lastLine and foundLine give them.
  signs: { type: Array, default: () => [] }
})
</script>
