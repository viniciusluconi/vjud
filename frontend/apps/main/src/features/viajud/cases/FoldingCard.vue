<template>
  <Collapsible v-model:open="open" class="box min-w-0 bg-card">
    <CollapsibleTrigger
      class="group flex min-h-12 w-full items-center gap-2 rounded-lg px-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-5"
    >
      <h2 class="ui-heading flex-1">{{ title }}</h2>
      <IconExpand
        class="size-5 text-muted-foreground transition-transform group-data-[state=open]:rotate-180"
        aria-hidden="true"
      />
    </CollapsibleTrigger>
    <CollapsibleContent>
      <div class="px-4 pb-4 sm:px-5"><slot /></div>
    </CollapsibleContent>
  </Collapsible>
</template>

<script setup>
import { ref } from 'vue'
import IconExpand from '~icons/material-symbols/expand-more-rounded'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from '@shared-ui/components/ui/collapsible'

const props = defineProps({
  title: { type: String, required: true },
  startOpen: { type: Boolean, default: false }
})
const open = ref(props.startOpen)
</script>
