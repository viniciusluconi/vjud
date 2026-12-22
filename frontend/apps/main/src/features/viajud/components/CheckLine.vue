<template>
  <div class="flex items-start gap-2.5">
    <Checkbox
      :id="id"
      class="mt-px"
      :checked="checked"
      :disabled="disabled"
      :aria-describedby="$slots.hint ? `${id}-hint` : undefined"
      @update:checked="checked = $event"
    />
    <div class="min-w-0 space-y-1">
      <label
        :for="id"
        class="block text-sm leading-snug"
        :class="disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'"
      >
        <slot />
      </label>
      <p v-if="$slots.hint" :id="`${id}-hint`" class="text-xs text-muted-foreground">
        <slot name="hint" />
      </p>
    </div>
  </div>
</template>

<script setup>
import { useId } from 'vue'
import { Checkbox } from '@shared-ui/components/ui/checkbox'

defineProps({ disabled: { type: Boolean, default: false } })
const checked = defineModel({ type: Boolean, default: false })
const id = useId()
</script>
