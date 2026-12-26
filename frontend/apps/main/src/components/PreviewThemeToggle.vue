<template>
  <Tabs v-model="theme">
    <TabsList variant="track" class="h-8 p-0.5">
      <TabsTrigger
        value="light"
        class="px-2"
        data-preview-theme="light"
        :aria-label="$t('globals.terms.light')"
      >
        <IconLightMode class="size-3.5" />
      </TabsTrigger>
      <TabsTrigger
        value="dark"
        class="px-2"
        data-preview-theme="dark"
        :aria-label="$t('globals.terms.dark')"
      >
        <IconDarkMode class="size-3.5" />
      </TabsTrigger>
    </TabsList>
  </Tabs>
</template>

<script setup>
import { Tabs, TabsList, TabsTrigger } from '@shared-ui/components/ui/tabs'
import IconDarkMode from '~icons/material-symbols/dark-mode-outline-rounded'
import IconLightMode from '~icons/material-symbols/light-mode-outline-rounded'

const theme = defineModel({ type: String, default: 'light' })
</script>
