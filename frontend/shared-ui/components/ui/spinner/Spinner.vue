<template>
  <div :class="containerClass" role="status">
    <div class="flex items-center justify-center gap-2">
      <SpinnerRing :class="spinnerClass" />
      <span v-if="text" :class="textClass">{{ text }}</span>
      <span v-else class="sr-only">{{ $t('globals.terms.loading') }}</span>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import SpinnerRing from './SpinnerRing.vue'

const props = defineProps({
  size: {
    type: String,
    default: 'md',
    validator: (value) => ['xs', 'sm', 'md', 'lg'].includes(value)
  },
  variant: {
    type: String,
    default: 'primary',
    validator: (value) => ['primary', 'muted'].includes(value)
  },
  text: {
    type: String,
    default: ''
  },
  inline: {
    type: Boolean,
    default: false
  },
  center: {
    type: Boolean,
    default: true
  },
  absolute: {
    type: Boolean,
    default: true
  }
})

const sizeClasses = {
  xs: 'size-3',
  sm: 'size-4',
  md: 'size-6',
  lg: 'size-10'
}

const colorClasses = {
  primary: 'text-brand',
  muted: 'text-muted-foreground'
}

const containerClass = computed(() => {
  const classes = []

  if (props.absolute) {
    classes.push('absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 z-50')
  } else {
    if (props.inline) {
      classes.push('inline-flex items-center gap-2')
    } else {
      classes.push('flex items-center gap-2')
    }

    if (props.center) {
      classes.push('justify-center')
    }
  }

  return classes.join(' ')
})

const spinnerClass = computed(() => {
  const sizeClass = sizeClasses[props.size] || sizeClasses.md
  const colorClass = colorClasses[props.variant]

  return `${sizeClass} ${colorClass}`
})

const textClass = computed(() => {
  const sizeMap = {
    xs: 'text-xs',
    sm: 'text-sm',
    md: 'text-sm',
    lg: 'text-base'
  }

  return `${sizeMap[props.size] || 'text-sm'} text-muted-foreground`
})
</script>
