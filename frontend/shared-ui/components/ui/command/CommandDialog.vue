<script setup>
import { computed } from 'vue'
import { useForwardPropsEmits } from 'radix-vue'
import Command from './Command.vue'
import { Dialog, DialogContent } from '../dialog'

const props = defineProps({
  open: { type: Boolean, required: false },
  defaultOpen: { type: Boolean, required: false },
  modal: { type: Boolean, required: false },
  searchTerm: { type: String, required: false },
  selectedValue: { type: null, required: false },
  filterFunction: { type: Function, required: false },
  class: { type: String, required: false },
  commandClass: { type: String, required: false }
})
const emits = defineEmits(['update:open', 'update:searchTerm', 'update:selectedValue'])

const delegatedProps = computed(() => {
  const delegated = { ...props }
  delete delegated.class
  delete delegated.commandClass
  delete delegated.selectedValue
  return delegated
})

const forwarded = useForwardPropsEmits(delegatedProps, emits)
</script>

<template>
  <Dialog v-bind="forwarded">
    <DialogContent :class="['gap-0 overflow-hidden p-0 !animate-none data-[state=open]:[&>*]:animate-none', props.class]" overlay-class="!animate-none">
      <Command
        :search-term="props.searchTerm"
        :selected-value="props.selectedValue"
        :filter-function="props.filterFunction"
        @update:search-term="$emit('update:searchTerm', $event)"
        @update:selected-value="$emit('update:selectedValue', $event)"
        :class="['[&_[cmdk-group]:not([hidden])_~[cmdk-group]]:pt-0', props.commandClass]"
      >
        <slot />
      </Command>
    </DialogContent>
  </Dialog>
</template>
