<template>
  <div v-if="dueAt" class="flex justify-start items-center space-x-2">
    <span v-if="sla?.status === 'overdue'" key="overdue" :class="compact ? 'sla-compact text-destructive' : 'sla-badge sla-overdue'">
      <IconError class="size-3.5 shrink-0" aria-hidden="true" />
      <span class="sla-text">
        <span v-if="compact">{{ label ? `${label} ${sla.value}` : sla.value }}</span>
        <span v-else-if="!showExtra">{{ label }}</span>
        <span v-else>{{ label }} {{ $t('sla.overdueBy') }} {{ sla.value }} </span>
      </span>
    </span>

    <Tooltip v-else-if="sla?.status === 'hit' && showExtra" key="sla-hit">
      <TooltipTrigger as-child>
        <span class="inline-flex items-center text-success rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" tabindex="0">
          <IconCheckCircle class="size-3.5" aria-hidden="true" />
          <span class="sr-only">{{ label }} {{ $t('sla.met') }}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent>{{ label }} {{ $t('sla.met') }}</TooltipContent>
    </Tooltip>

    <span v-else-if="sla?.status === 'remaining'" key="remaining" :class="compact ? 'sla-compact text-warning' : 'sla-badge sla-remaining'">
      <component :is="compact ? IconTimer : IconSchedule" class="size-3.5 shrink-0" aria-hidden="true" />
      <span class="sla-text">{{ label ? `${label} ${sla.value}` : sla.value }}</span>
    </span>
  </div>
</template>

<script setup>
import { toRef, watch } from 'vue'
import { useSla } from '@main/composables/useSla'
import IconCheckCircle from '~icons/material-symbols/check-circle-outline-rounded'
import IconError from '~icons/material-symbols/error-outline-rounded'
import IconSchedule from '~icons/material-symbols/schedule-outline-rounded'
import IconTimer from '~icons/material-symbols/timer-outline-rounded'
import { Tooltip, TooltipTrigger, TooltipContent } from '@shared-ui/components/ui/tooltip'
const props = defineProps({
  dueAt: String,
  actualAt: String,
  label: String,
  compact: { type: Boolean, default: false },
  showExtra: {
    type: Boolean,
    default: true
  }
})

const emit = defineEmits(['status'])
let sla = useSla(toRef(props, 'dueAt'), toRef(props, 'actualAt'))

watch(
  sla,
  (newVal) => {
    if (newVal?.status) emit('status', newVal.status)
  },
  { immediate: true }
)
</script>

<style scoped>
.sla-badge {
  @apply inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold;
}

.sla-compact {
  @apply inline-flex items-center gap-0.5 text-xs tabular-nums;
}

.sla-overdue {
  @apply bg-[var(--avatar-red-surface)] text-destructive;
}

.sla-remaining {
  @apply bg-[var(--avatar-yellow-surface)] text-warning;
}

.sla-text {
  @apply whitespace-nowrap;
}
</style>
