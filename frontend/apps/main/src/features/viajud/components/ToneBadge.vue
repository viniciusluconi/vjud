<template>
  <Badge
    :variant="look.variant"
    class="gap-1 whitespace-nowrap font-medium shadow-none"
    :class="look.class"
  >
    <IconProgress v-if="tone === 'progress'" class="size-3 animate-spin" aria-hidden="true" />
    <slot />
  </Badge>
</template>

<script setup>
import { computed } from 'vue'
import IconProgress from '~icons/material-symbols/progress-activity-outline-rounded'
import { Badge } from '@shared-ui/components/ui/badge'

const LOOKS = {
  new: { variant: 'outline', class: 'border-primary/30 bg-primary/10 text-primary' },
  progress: { variant: 'secondary' },
  done: { variant: 'success' },
  attention: { variant: 'outline', class: 'border-warning/40 bg-warning/10 text-warning-600' },
  error: { variant: 'outline', class: 'border-destructive/40 bg-destructive/10 text-destructive' },
  plain: { variant: 'outline', class: 'text-muted-foreground' }
}

const props = defineProps({
  // 'new' | 'progress' | 'done' | 'attention' | 'error' | 'plain'
  tone: { type: String, default: 'plain' }
})
const look = computed(() => LOOKS[props.tone] || LOOKS.plain)
</script>
