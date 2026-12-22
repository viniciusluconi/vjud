<template>
  <DropdownMenu v-if="actions.length">
    <DropdownMenuTrigger as-child>
      <Button
        :variant="variant"
        :size="size"
        :aria-label="t('viajud.action.moreFor', { number: caseNumber })"
        :title="t('globals.messages.moreActions')"
      >
        <IconMoreVert aria-hidden="true" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" class="max-w-[calc(100vw-2rem)]">
      <DropdownMenuItem
        v-for="action in actions"
        :key="action.action"
        :class="{ 'text-destructive focus:text-destructive': action.action === 'cancelar' }"
        @select="$emit('run', action)"
      >
        <component :is="ACTION_ICONS[action.action]" aria-hidden="true" />
        {{ t(action.label) }}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import IconMoreVert from '~icons/material-symbols/more-vert-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@shared-ui/components/ui/dropdown-menu'
import { ACTION_ICONS } from './actionIcons'

defineProps({
  actions: { type: Array, required: true },
  caseNumber: { type: String, default: '' },
  size: { type: String, default: 'icon-sm' },
  variant: { type: String, default: 'ghost' }
})
defineEmits(['run'])
const { t } = useI18n()
</script>
