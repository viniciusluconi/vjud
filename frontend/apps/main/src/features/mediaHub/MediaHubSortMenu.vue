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
      <DropdownMenuLabel :class="LABEL_CLASS">{{ t('mediaHub.sentBy') }}</DropdownMenuLabel>
      <DropdownMenuRadioGroup v-model="sender">
        <DropdownMenuRadioItem v-for="option in SENDERS" :key="option" :value="option" :class="RADIO_CLASS">
          {{ t(`mediaHub.sender.${option}`) }}
        </DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
      <DropdownMenuSeparator class="mx-2 my-1" />
      <DropdownMenuLabel :class="LABEL_CLASS">{{ t('mediaHub.sortBy') }}</DropdownMenuLabel>
      <DropdownMenuRadioGroup v-model="order">
        <DropdownMenuRadioItem v-for="option in orders" :key="option" :value="option" :class="RADIO_CLASS">
          {{ t(`mediaHub.sort.${option}`) }}
        </DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconSort from '~icons/material-symbols/sort'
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

const LABEL_CLASS = 'px-3 py-2 text-xs font-semibold text-muted-foreground'
// The empty circle of the ones not chosen, around the shared item's dot.
const RADIO_CLASS =
  'before:absolute before:left-[11px] before:size-[18px] before:rounded-full before:border-2 before:border-muted-foreground/70 data-[state=checked]:before:border-primary [&>span]:left-[13px] [&>span]:text-primary'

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
