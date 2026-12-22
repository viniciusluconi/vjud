<template>
  <Select v-model="model" :disabled="disabled">
    <SelectTrigger :id="id" :aria-describedby="describedBy"
      ><SelectValue :placeholder="placeholder"
    /></SelectTrigger>
    <SelectContent>
      <SelectItem v-for="option in options" :key="option.id" :value="option.id">{{
        option.nome
      }}</SelectItem>
    </SelectContent>
  </Select>
</template>

<script setup>
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@shared-ui/components/ui/select'

defineProps({
  // [{ id, nome }], as the API lists its options.
  options: { type: Array, required: true },
  id: { type: String, default: undefined },
  describedBy: { type: String, default: undefined },
  placeholder: { type: String, default: '' },
  disabled: { type: Boolean, default: false }
})
const model = defineModel({ type: String })
</script>
