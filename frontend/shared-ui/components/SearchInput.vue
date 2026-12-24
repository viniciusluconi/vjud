<template>
  <div class="relative">
    <Spinner
      v-if="loading"
      size="sm"
      variant="muted"
      :absolute="false"
      :center="false"
      :class="['absolute top-1/2 size-5 -translate-y-1/2 pointer-events-none', iconClass]"
    />
    <IconSearch
      v-else
      :class="['absolute top-1/2 size-5 -translate-y-1/2 text-muted-foreground pointer-events-none', iconClass]"
      aria-hidden="true"
    />
    <!-- No border: a filled field that only gets a little darker under the pointer and while typing. -->
    <Input
      ref="input"
      :model-value="modelValue"
      :placeholder="placeholder"
      :aria-label="ariaLabel || placeholder"
      :class="['pl-10', modelValue ? 'pr-10' : 'pr-3', 'border-transparent bg-[var(--chat-hover)] shadow-none hover:bg-[var(--chat-hover-strong)] focus-visible:bg-[var(--chat-hover-strong)] focus-visible:ring-0', inputClass]"
      @update:model-value="emit('update:modelValue', $event)"
    />
    <slot name="trailing" />
    <Button
      v-if="modelValue"
      type="button"
      variant="ghost"
      size="icon-xs"
      :aria-label="clearLabel"
      class="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground"
      @click="clear"
    >
      <IconClose aria-hidden="true" />
    </Button>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import IconClose from '~icons/material-symbols/close-outline'
import IconSearch from '~icons/material-symbols/search-outline'
import { Input } from '@shared-ui/components/ui/input'
import { Button } from '@shared-ui/components/ui/button'
import { Spinner } from '@shared-ui/components/ui/spinner'

defineProps({
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  ariaLabel: { type: String, default: '' },
  clearLabel: { type: String, default: '' },
  inputClass: { type: [String, Array, Object], default: '' },
  // Where the magnifier sits; the text starts after it through inputClass.
  iconClass: { type: String, default: 'left-3' },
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
