<script setup>
import { computed } from 'vue'
import IconSearch from '~icons/material-symbols/search-outline-rounded'
import { ComboboxInput, useForwardProps } from 'radix-vue'
import { cn } from '../../../lib/utils'
import Spinner from '@shared-ui/components/ui/spinner/Spinner.vue'

defineOptions({
  inheritAttrs: false
})

const props = defineProps({
  type: { type: String, required: false },
  disabled: { type: Boolean, required: false },
  autoFocus: { type: Boolean, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false },
  loading: { type: Boolean, required: false, default: false }
})

const delegatedProps = computed(() => {
  const { class: _, loading: __, ...delegated } = props

  return delegated
})

const forwardedProps = useForwardProps(delegatedProps)
</script>

<template>
  <div class="flex items-center border-b px-4" cmdk-input-wrapper>
    <Spinner
      v-if="loading"
      size="xs"
      variant="muted"
      :absolute="false"
      class="mr-3 size-5 shrink-0"
    />
    <IconSearch v-else class="mr-3 size-5 shrink-0 text-muted-foreground" />
    <ComboboxInput
      v-bind="{ ...forwardedProps, ...$attrs }"
      auto-focus
      :class="
        cn(
          'flex h-11 w-full bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:text-disabled-foreground',
          props.class
        )
      "
    />
  </div>
</template>
