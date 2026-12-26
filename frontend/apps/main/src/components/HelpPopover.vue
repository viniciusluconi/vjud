<template>
  <Popover>
    <PopoverTrigger as-child>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        class="text-muted-foreground"
        :aria-label="$t('globals.terms.help')"
      >
        <IconHelp aria-hidden="true" />
      </Button>
    </PopoverTrigger>
    <PopoverContent align="start" class="w-[28rem] max-w-[calc(100vw-2rem)]">
      <p class="text-xs leading-relaxed">{{ text }}</p>
    </PopoverContent>
  </Popover>
</template>

<script setup>
import { Button } from '@shared-ui/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@shared-ui/components/ui/popover'
import IconHelp from '~icons/material-symbols/help-outline-rounded'

defineProps({
  text: {
    type: String,
    required: true
  }
})
</script>
