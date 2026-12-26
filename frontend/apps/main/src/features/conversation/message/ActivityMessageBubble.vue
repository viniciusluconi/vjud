<template>
  <!-- A system notice as a chip centred over the conversation, as in WhatsApp. -->
  <div class="flex justify-center px-6">
    <div
      class="chat-chip max-w-full rounded-[7.5px] px-3 py-1.5 text-center text-xs leading-4 text-muted-foreground"
    >
      {{ message.content }}
      <Tooltip>
        <TooltipTrigger>
          <span class="ml-1 tabular-nums opacity-80">{{ time }}</span>
        </TooltipTrigger>
        <TooltipContent>
          <p>
            {{ formatFullTimestamp(message.updated_at) }}
          </p>
        </TooltipContent>
      </Tooltip>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatFullTimestamp } from '@shared-ui/utils/datetime.js'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'

const props = defineProps({
  message: Object
})
const { locale } = useI18n()

const time = computed(() => {
  const date = new Date(props.message.updated_at)
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' })
})
</script>
