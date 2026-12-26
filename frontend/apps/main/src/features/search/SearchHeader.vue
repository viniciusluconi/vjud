<template>
  <div class="flex h-16 shrink-0 items-center gap-2 border-b border-border px-2.5">
    <!-- No inbox sidebar anymore: go back to the conversation list instead. -->
    <Button
      variant="ghost"
      size="icon"
      as-child
      class="shrink-0 max-lg:size-11"
    >
      <router-link :to="backTarget" :aria-label="t('globals.messages.back')">
        <IconArrowBack aria-hidden="true" />
      </router-link>
    </Button>
    <h1 class="min-w-0 truncate text-base font-normal leading-6">{{ t('globals.terms.search') }}</h1>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useStorage } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import IconArrowBack from '~icons/material-symbols/arrow-back-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { useIsMobile } from '@shared-ui/composables'

const { t } = useI18n()
const isMobile = useIsMobile()
const lastInboxPath = useStorage('lastInboxPath', '')

// The list as it was left; on phones without the open conversation, which would cover it.
const backTarget = computed(() => {
  if (!lastInboxPath.value) return { name: 'inboxes' }
  if (!isMobile.value) return lastInboxPath.value
  return lastInboxPath.value.replace(/\/conversation\/[^/]+$/, '') || { name: 'inboxes' }
})
</script>
