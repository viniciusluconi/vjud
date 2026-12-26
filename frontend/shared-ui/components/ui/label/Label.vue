<script setup>
import { computed } from 'vue'
import { Label } from 'radix-vue'
import { cn } from '../../../lib/utils'

const props = defineProps({
  for: { type: String, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false }
})

// The text of an option, after its box, radio or switch; anything else is the caption of a field.
const OPTION =
  '[:is([role=checkbox],[role=radio],[role=switch])~&]:font-normal [:is([role=checkbox],[role=radio],[role=switch])~&]:tracking-normal [:is([role=checkbox],[role=radio],[role=switch])~&]:text-foreground'

const delegatedProps = computed(() => {
  const { class: _, ...delegated } = props

  return delegated
})
</script>

<template>
  <Label
    v-bind="delegatedProps"
    :class="
      cn(
        'text-sm font-semibold leading-5 tracking-label text-muted-foreground peer-disabled:cursor-not-allowed peer-disabled:opacity-70',
        OPTION,
        props.class
      )
    "
  >
    <slot />
  </Label>
</template>
