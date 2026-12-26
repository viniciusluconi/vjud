<template>
  <!-- A note about the case or the act: what happened, what to check, what will be sent. -->
  <div
    class="flex gap-3 rounded-lg px-4 py-3 text-sm leading-5 [overflow-wrap:anywhere]"
    :class="LOOKS[tone].class"
    :role="tone === 'error' ? 'alert' : undefined"
  >
    <component
      :is="LOOKS[tone].icon"
      class="size-5 shrink-0"
      :class="LOOKS[tone].iconClass"
      aria-hidden="true"
    />
    <div class="min-w-0 flex-1 space-y-2"><slot /></div>
  </div>
</template>

<script setup>
import IconError from '~icons/material-symbols/error-outline-rounded'
import IconInfo from '~icons/material-symbols/info-outline-rounded'
import IconWarning from '~icons/material-symbols/warning-outline-rounded'
import { SpinnerRing } from '@shared-ui/components/ui/spinner'

const LOOKS = {
  info: {
    icon: IconInfo,
    class: 'bg-muted',
    iconClass: 'text-muted-foreground'
  },
  progress: { icon: SpinnerRing, class: 'bg-muted', iconClass: 'text-brand' },
  warning: {
    icon: IconWarning,
    class: 'bg-warning-soft',
    iconClass: 'text-warning'
  },
  error: {
    icon: IconError,
    class: 'bg-destructive-soft',
    iconClass: 'text-destructive'
  }
}

defineProps({ tone: { type: String, default: 'info' } })
</script>
