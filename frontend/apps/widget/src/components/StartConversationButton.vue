<template>
  <Button
    v-if="canStartNewConversation"
    type="button"
    class="h-10 gap-2 rounded-[10px] px-4 text-sm font-semibold"
    @click="startNewConversation"
  >
    {{ label }}
    <IconSend v-if="arrow" class="size-[18px]" aria-hidden="true" />
  </Button>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconSend from '~icons/material-symbols/send-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { useStartConversation } from '@widget/composables/useStartConversation.js'

const props = defineProps({
  fallbackLabel: { type: String, default: 'globals.messages.startNewConversation' },
  arrow: { type: Boolean, default: false }
})

const { t } = useI18n()
const { configuredLabel, canStartNewConversation, startNewConversation } = useStartConversation()
const label = computed(() => configuredLabel.value || t(props.fallbackLabel))
</script>
