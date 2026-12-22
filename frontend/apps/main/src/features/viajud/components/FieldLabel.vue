<template>
  <div class="min-w-0 space-y-2">
    <Label :for="id">{{ label }}</Label>
    <slot :id="id" :described-by="hint || $slots.hint ? `${id}-hint` : undefined" />
    <p v-if="hint || $slots.hint" :id="`${id}-hint`" class="text-xs text-muted-foreground">
      <slot name="hint">{{ hint }}</slot>
    </p>
  </div>
</template>

<script setup>
import { useId } from 'vue'
import { Label } from '@shared-ui/components/ui/label'

defineProps({
  label: { type: String, required: true },
  hint: { type: String, default: '' }
})
const id = useId()
</script>
