<template>
  <!-- A note about the case or the act: what happened, what to check, what will be sent. -->
  <div
    class="flex gap-2.5 rounded-lg border px-3.5 py-3 text-sm leading-relaxed [overflow-wrap:anywhere]"
    :class="LOOKS[tone].class"
    :role="tone === 'error' ? 'alert' : undefined"
  >
    <component
      :is="LOOKS[tone].icon"
      class="mt-0.5 size-4 shrink-0"
      :class="[LOOKS[tone].iconClass, { 'animate-spin': tone === 'progress' }]"
      aria-hidden="true"
    />
    <div class="min-w-0 flex-1 space-y-2"><slot /></div>
  </div>
</template>

<script setup>
import IconError from '~icons/material-symbols/error-outline-rounded'
import IconInfo from '~icons/material-symbols/info-outline-rounded'
import IconProgress from '~icons/material-symbols/progress-activity-outline-rounded'
import IconWarning from '~icons/material-symbols/warning-outline-rounded'

const LOOKS = {
  info: {
    icon: IconInfo,
    class: 'border-transparent bg-muted',
    iconClass: 'text-muted-foreground'
  },
  progress: { icon: IconProgress, class: 'border-transparent bg-muted', iconClass: 'text-primary' },
  warning: {
    icon: IconWarning,
    class: 'border-warning/40 bg-warning/10',
    iconClass: 'text-warning-600'
  },
  error: {
    icon: IconError,
    class: 'border-destructive/40 bg-destructive/10',
    iconClass: 'text-destructive'
  }
}

defineProps({ tone: { type: String, default: 'info' } })
</script>
