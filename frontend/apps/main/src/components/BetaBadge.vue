<template>
  <Badge
    variant="warning"
    class="shrink-0 px-1.5 text-[10px] leading-4"
  >
    <slot />
  </Badge>
</template>

<script setup>
import { Badge } from '@shared-ui/components/ui/badge'
</script>
