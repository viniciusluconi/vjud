<script setup>
import { useVModel } from '@vueuse/core'
import { cn } from '@shared-ui/lib/utils'
import { FIELD_FOCUS, FIELD_SURFACE } from '@shared-ui/lib/surfaces'

const props = defineProps({
  class: { type: null, required: false },
  defaultValue: { type: [String, Number], required: false },
  modelValue: { type: [String, Number], required: false }
})

const emits = defineEmits(['update:modelValue'])

const modelValue = useVModel(props, 'modelValue', emits, {
  passive: true,
  defaultValue: props.defaultValue
})
</script>

<template>
  <textarea
    v-model="modelValue"
    :class="
      cn(
        FIELD_SURFACE,
        FIELD_FOCUS,
        'flex min-h-20 w-full px-3 py-2.5 placeholder:text-muted-foreground',
        props.class
      )
    "
  />
</template>
