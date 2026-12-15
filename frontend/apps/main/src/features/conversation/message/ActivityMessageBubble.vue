<template>
  <!-- A system notice as a chip centred over the conversation, as in WhatsApp. -->
  <div class="flex justify-center px-6">
    <div
      class="chat-chip max-w-full rounded-[7.5px] px-3 py-1 text-center text-xs leading-5 text-muted-foreground"
    >
      {{ message.content }}
      <Tooltip>
        <TooltipTrigger>
          <span class="ml-1 tabular-nums opacity-80">{{ format(message.updated_at, 'p') }}</span>
        </TooltipTrigger>
        <TooltipContent>
          <p>
            {{ format(message.updated_at, "MMMM dd, yyyy 'at' HH:mm") }}
          </p>
        </TooltipContent>
      </Tooltip>
    </div>
  </div>
</template>

<script setup>
import { format } from 'date-fns'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'

defineProps({
  message: Object
})
</script>
