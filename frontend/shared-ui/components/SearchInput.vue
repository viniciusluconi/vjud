<template>
  <div class="relative">
    <Spinner
      v-if="loading"
      size="sm"
      variant="muted"
      :absolute="false"
      :center="false"
      class="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2"
    />
    <IconSearch
      v-else
      class="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
      aria-hidden="true"
    />
    <!-- WhatsApp's search: a filled pill without a line, white with the green one while it is in use. -->
    <Input
      ref="input"
      :model-value="modelValue"
      :placeholder="placeholder"
      :aria-label="ariaLabel || placeholder"
      :class="['rounded-full pl-12 max-lg:h-11', modelValue ? 'pr-11' : 'pr-4', SEARCH_FIELD]"
      @update:model-value="emit('update:modelValue', $event)"
    />
    <slot name="trailing" />
    <Button
      v-if="modelValue"
      type="button"
      variant="ghost"
      size="icon-xs"
      :aria-label="clearLabel"
      class="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
      @click="clear"
    >
      <IconClose aria-hidden="true" />
    </Button>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconSearch from '~icons/material-symbols/search-outline-rounded'
import { Input } from '@shared-ui/components/ui/input'
import { Button } from '@shared-ui/components/ui/button'
import { Spinner } from '@shared-ui/components/ui/spinner'
import { SEARCH_FIELD } from '@shared-ui/lib/surfaces'

defineProps({
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  ariaLabel: { type: String, default: '' },
  clearLabel: { type: String, default: '' },
  loading: { type: Boolean, default: false }
})

const emit = defineEmits(['update:modelValue', 'clear'])
const input = ref(null)

const clear = () => {
  emit('update:modelValue', '')
  emit('clear')
  input.value?.$el?.focus?.()
}

defineExpose({ input })
</script>
