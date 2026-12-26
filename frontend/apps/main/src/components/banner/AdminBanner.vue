<template>
  <div>
    <!-- Update notification -->
    <div
      v-if="appSettingsStore.settings['app.update']?.update?.is_new"
      class="border-b px-4 py-2.5"
    >
      <div class="flex items-center gap-3">
        <div class="flex-shrink-0">
          <IconDownload class="w-5 h-5 text-primary" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2 text-sm text-foreground">
            <span>{{ $t('update.newUpdateAvailable') }}</span>
            <a
              :href="appSettingsStore.settings['app.update'].update.url"
              target="_blank"
              rel="nofollow noopener noreferrer"
              class="font-semibold link-style focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1"
            >
              {{ appSettingsStore.settings['app.update'].update.release_version }}
            </a>
            <span class="text-muted-foreground">•</span>
            <span class="text-muted-foreground">
              {{ appSettingsStore.settings['app.update'].update.release_date }}
            </span>
          </div>

          <!-- Update description -->
          <div
            v-if="appSettingsStore.settings['app.update'].update.description"
            class="mt-2 text-xs text-muted-foreground"
          >
            {{ appSettingsStore.settings['app.update'].update.description }}
          </div>
        </div>
      </div>
    </div>

    <!-- Restart required notification -->
    <div
      v-if="appSettingsStore.settings['app.restart_required']"
      class="border-b px-4 py-2.5"
    >
      <div class="flex items-center gap-3">
        <div class="flex-shrink-0">
          <IconInfo class="w-5 h-5 text-primary" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="text-sm text-foreground">
            {{ $t('admin.banner.restartMessage') }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import IconInfo from '~icons/material-symbols/info-outline-rounded'
import { useAppSettingsStore } from '@/stores/appSettings'
const appSettingsStore = useAppSettingsStore()
</script>
