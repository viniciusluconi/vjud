<script setup>
import { useAttrs } from 'vue'
import { useVModel } from '@vueuse/core'
import { cn } from '@shared-ui/lib/utils'
import { FIELD_FOCUS, FIELD_SURFACE } from '@shared-ui/lib/surfaces'

const props = defineProps({
  defaultValue: { type: [String, Number], required: false },
  modelValue: { type: [String, Number], required: false },
  class: { type: null, required: false }
})

const emits = defineEmits(['update:modelValue'])

// A password field holds a secret of the settings, unless its autocomplete says otherwise.
// The browser would fill in the password of the site.
const attrs = useAttrs()

const modelValue = useVModel(props, 'modelValue', emits, {
  passive: true,
  defaultValue: props.defaultValue
})
</script>

<template>
  <input
    v-model="modelValue"
    :autocomplete="attrs.type === 'password' ? 'new-password' : undefined"
    :class="
      cn(
        FIELD_SURFACE,
        FIELD_FOCUS,
        'flex h-10 w-full px-3 py-1 file:border-0 file:bg-transparent file:text-sm file:font-semibold file:text-primary placeholder:text-muted-foreground placeholder-shown:text-ellipsis',
        props.class
      )
    "
  />
</template>
