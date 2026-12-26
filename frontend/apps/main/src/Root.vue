<template>
  <TooltipProvider :delay-duration="150">
    <Toaster
      class="pointer-events-auto"
      :position="isMobile ? 'top-center' : 'bottom-left'"
      close-button
      :theme="mode === 'auto' ? 'system' : mode"
    />
    <RouterView />
  </TooltipProvider>
</template>

<script setup>
import { useColorMode } from '@vueuse/core'
import { RouterView } from 'vue-router'
import { useIsMobile } from '@shared-ui/composables'
import { Toaster } from '@shared-ui/components/ui/sonner'
import { TooltipProvider } from '@shared-ui/components/ui/tooltip'

const mode = useColorMode()
// WhatsApp Web's corner. On a phone that is where the composer and the tabs are.
const isMobile = useIsMobile()
</script>
