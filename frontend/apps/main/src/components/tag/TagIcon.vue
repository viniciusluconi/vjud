<template>
  <component
    :is="TAG_ICONS[icon] || TAG_ICONS[DEFAULT_TAG_ICON]"
    :class="color ? 'tag-color' : 'text-primary'"
    :style="color ? { '--tag-color': color } : undefined"
    aria-hidden="true"
  />
</template>

<script setup>
import { DEFAULT_TAG_ICON, TAG_ICONS } from './tagIcons'

// Empty for the app's own.
defineProps({
  color: { type: String, default: '' },
  icon: { type: String, default: '' }
})
</script>
