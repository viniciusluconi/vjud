<template>
  <!-- Who sent it and in which order, as WhatsApp's "Sort by" menu. -->
  <DropdownMenu>
    <Tooltip>
      <TooltipTrigger as-child>
        <DropdownMenuTrigger as-child>
          <Button type="button" variant="ghost" size="icon" :aria-label="t('mediaHub.sortBy')">
            <IconSort aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
      </TooltipTrigger>
      <TooltipContent>{{ t('mediaHub.sortBy') }}</TooltipContent>
    </Tooltip>
    <DropdownMenuContent align="end" class="min-w-[151px]">
      <DropdownMenuLabel>{{ t('mediaHub.sentBy') }}</DropdownMenuLabel>
      <DropdownMenuRadioGroup v-model="sender">
        <DropdownMenuRadioItem v-for="option in SENDERS" :key="option" :value="option">
          {{ t(`mediaHub.sender.${option}`) }}
        </DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
      <DropdownMenuSeparator />
      <DropdownMenuLabel>{{ t('mediaHub.sortBy') }}</DropdownMenuLabel>
      <DropdownMenuRadioGroup v-model="order">
        <DropdownMenuRadioItem v-for="option in orders" :key="option" :value="option">
          {{ t(`mediaHub.sort.${option}`) }}
        </DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconSort from '~icons/material-symbols/sort-rounded'
import { Button } from '@shared-ui/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@shared-ui/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'

const SENDERS = ['all', 'me', 'others']

const props = defineProps({
  sentBy: { type: String, default: '' },
  sort: { type: String, required: true },
  // Links have no size.
  bySize: { type: Boolean, default: true }
})
const emit = defineEmits(['update:sentBy', 'update:sort'])
const { t } = useI18n()

const orders = computed(() => ['newest', 'oldest', ...(props.bySize ? ['largest'] : [])])
const sender = computed({
  get: () => props.sentBy || 'all',
  set: (value) => emit('update:sentBy', value === 'all' ? '' : value)
})
const order = computed({
  get: () => (props.sort === 'largest' && !props.bySize ? 'newest' : props.sort),
  set: (value) => emit('update:sort', value)
})
</script>
