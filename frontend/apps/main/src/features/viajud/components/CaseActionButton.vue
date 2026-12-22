<template>
  <Button
    :variant="variant || (action.action === 'cancelar' ? 'outline' : 'default')"
    :size="size"
    :title="action.hint ? t(action.hint) : undefined"
    :aria-label="`${t(action.hint || action.label)} · ${caseNumber}`"
    @click="$emit('run', action)"
  >
    <component :is="ACTION_ICONS[action.action]" aria-hidden="true" />
    {{ t(action.label) }}
  </Button>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { Button } from '@shared-ui/components/ui/button'
import { ACTION_ICONS } from './actionIcons'

defineProps({
  action: { type: Object, required: true },
  caseNumber: { type: String, default: '' },
  size: { type: String, default: 'sm' },
  variant: { type: String, default: '' }
})
defineEmits(['run'])
const { t } = useI18n()
</script>
