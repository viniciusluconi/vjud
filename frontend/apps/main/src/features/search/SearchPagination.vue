<template>
  <div class="sticky bottom-0 mt-auto bg-card pb-4 pt-3">
    <div
      class="flex items-center justify-between gap-4 rounded-md border border-border px-4 py-3 shadow-sm"
    >
      <Select :model-value="perPage" @update:model-value="handlePerPageChange">
        <SelectTrigger class="h-10 w-[70px] sm:h-8">
          <SelectValue :placeholder="String(perPage)" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem v-for="option in perPageOptions" :key="option" :value="option">
            {{ option }}
          </SelectItem>
        </SelectContent>
      </Select>

      <div class="flex items-center gap-1">
        <Button
          type="button"
          :aria-label="$t('globals.messages.previousPage')"
          variant="ghost"
          size="icon-sm"
          :class="STEP_BUTTON_CLASS"
          :disabled="page <= 1"
          @click="goToPage(page - 1)"
        >
          <IconChevronLeft aria-hidden="true" />
        </Button>
        <Button
          type="button"
          :aria-label="$t('globals.messages.nextPage')"
          variant="ghost"
          size="icon-sm"
          :class="STEP_BUTTON_CLASS"
          :disabled="!hasMore"
          @click="goToPage(page + 1)"
        >
          <IconChevronRight aria-hidden="true" />
        </Button>
      </div>
    </div>
  </div>
</template>

<script setup>
const STEP_BUTTON_CLASS = 'max-sm:size-10'

import IconChevronLeft from '~icons/material-symbols/chevron-left-outline-rounded'
import IconChevronRight from '~icons/material-symbols/chevron-right-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@shared-ui/components/ui/select'

const props = defineProps({
  page: { type: Number, required: true },
  perPage: { type: Number, required: true },
  hasMore: { type: Boolean, required: true },
  perPageOptions: { type: Array, default: () => [15, 30, 50, 100] }
})

const emit = defineEmits(['change'])

function goToPage(page) {
  if (page < 1 || (page > props.page && !props.hasMore)) return
  emit('change', { page, perPage: props.perPage })
}

function handlePerPageChange(perPage) {
  emit('change', { page: 1, perPage })
}
</script>
