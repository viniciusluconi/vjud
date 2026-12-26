<template>
  <Badge
    :variant="look.variant"
    class="gap-1 whitespace-nowrap"
    :class="look.class"
  >
    <SpinnerRing v-if="tone === 'progress'" class="size-3" />
    <slot />
  </Badge>
</template>

<script setup>
import { computed } from 'vue'
import { Badge } from '@shared-ui/components/ui/badge'
import { SpinnerRing } from '@shared-ui/components/ui/spinner'

const LOOKS = {
  new: { variant: 'info' },
  progress: { variant: 'secondary' },
  done: { variant: 'success' },
  attention: { variant: 'warning' },
  error: { variant: 'danger' },
  plain: { variant: 'outline', class: 'text-muted-foreground' }
}

const props = defineProps({
  // 'new' | 'progress' | 'done' | 'attention' | 'error' | 'plain'
  tone: { type: String, default: 'plain' }
})
const look = computed(() => LOOKS[props.tone] || LOOKS.plain)
</script>
