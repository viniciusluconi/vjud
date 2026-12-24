<template>
  <!-- Every emoji, for a reaction the quick row does not have. -->
  <EmojiPanel reactions @select="(emoji) => emit('select', emoji)" />
</template>

<script setup>
import EmojiPanel from '@main/features/emoji/EmojiPanel.vue'

const emit = defineEmits(['select'])
</script>
