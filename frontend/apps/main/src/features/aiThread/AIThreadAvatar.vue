<template>
  <!-- The assistant's photo, else a white robot on the primary blue. Dark mode's primary is too
       light for a white icon, so it keeps the light theme's primary blue. -->
  <Avatar v-if="url" class="shrink-0 rounded-full" :class="sizeClass">
    <AvatarImage :src="url" class="object-cover" />
    <AvatarFallback :name="name" />
  </Avatar>
  <span
    v-else
    class="flex shrink-0 items-center justify-center rounded-full bg-primary text-white dark:bg-[hsl(215.2_73.1%_48%)]"
    :class="sizeClass"
    aria-hidden="true"
  >
    <IconSmartToy :class="size === 'lg' ? 'size-6' : 'size-5'" />
  </span>
</template>

<script setup>
import { computed } from 'vue'
import IconSmartToy from '~icons/material-symbols/smart-toy-outline-rounded'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'

const props = defineProps({
  url: { type: String, default: '' },
  name: { type: String, default: '' },
  // lg: 48px, as list rows; md: 40px, as headers.
  size: { type: String, default: 'lg' }
})

const sizeClass = computed(() => (props.size === 'lg' ? 'size-12' : 'size-10'))
</script>
