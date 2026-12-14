<template>
  <!-- Every emoji, for a reaction the quick row does not have. -->
  <EmojiPicker
    :native="true"
    :disable-skin-tones="false"
    :static-texts="{ placeholder: $t('globals.terms.search') }"
    @select="(emoji) => emit('select', emoji.i)"
  />
</template>

<script setup>
import { defineAsyncComponent } from 'vue'

const EmojiPicker = defineAsyncComponent(async () => {
  const [mod] = await Promise.all([import('vue3-emoji-picker'), import('vue3-emoji-picker/css')])
  return mod.default
})

const emit = defineEmits(['select'])
</script>
