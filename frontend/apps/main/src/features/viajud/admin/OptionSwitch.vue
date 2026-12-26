<template>
  <div class="flex items-start gap-3">
    <Switch
      :id="id"
      class="mt-0.5"
      :checked="model === '1'"
      :aria-describedby="hint ? `${id}-hint` : undefined"
      @update:checked="(on) => (model = on ? '1' : '0')"
    />
    <div class="min-w-0 space-y-1">
      <label :for="id" class="block cursor-pointer text-sm font-semibold">{{ label }}</label>
      <p v-if="hint" :id="`${id}-hint`" class="text-sm text-muted-foreground">{{ hint }}</p>
    </div>
  </div>
</template>

<script setup>
import { useId } from 'vue'
import { Switch } from '@shared-ui/components/ui/switch'

defineProps({
  label: { type: String, required: true },
  hint: { type: String, default: '' }
})
// '1' or '0', as the API stores it.
const model = defineModel({ type: String })
const id = useId()
</script>
