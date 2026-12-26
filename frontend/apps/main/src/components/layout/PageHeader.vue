<template>
  <div v-if="!isHidden" class="shrink-0">
    <div class="flex h-16 shrink-0 items-center gap-2 pl-2.5 pr-4">
      <SidebarTrigger class="cursor-pointer" />
      <h1 class="min-w-0 truncate text-base font-normal leading-6">
        {{ title }}
      </h1>
    </div>
    <Separator />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { Separator } from '@shared-ui/components/ui/separator'
import { SidebarTrigger } from '@shared-ui/components/ui/sidebar'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'

const route = useRoute()
const { t } = useI18n()
const title = computed(() => {
  const key = route.meta?.titleKey
  if (!key) return ''
  return t(key, route.meta?.titleCount || 1)
})
const isHidden = computed(() => route.meta.hidePageHeader === true)
</script>
