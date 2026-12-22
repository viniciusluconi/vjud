<template>
  <AdminSplitLayout>
    <template #content>
      <ConfigState :loading="loading" :error="error" :ready="Boolean(config)" @retry="load">
        <ul class="box divide-y divide-border/60 bg-card">
          <li v-for="system in systems" :key="system.id">
            <router-link
              :to="{ name: 'viajud-court', params: { system: system.id } }"
              class="flex items-center gap-3 px-4 py-3.5 outline-none transition-colors hover:bg-[var(--chat-hover)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <IconCourt class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span class="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
                <span class="block font-medium sm:w-44">{{ store.labelOf(system.id) }}</span>
                <AccessState :state="config.sistemas[system.id]" />
              </span>
              <IconChevron class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </router-link>
          </li>
        </ul>
      </ConfigState>
    </template>
    <template #help>
      <p>{{ t('viajud.court.help') }}</p>
      <p>{{ t('viajud.court.helpLogin') }}</p>
    </template>
  </AdminSplitLayout>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconChevron from '~icons/material-symbols/chevron-right-outline-rounded'
import IconCourt from '~icons/material-symbols/account-balance-outline-rounded'
import AdminSplitLayout from '@/layouts/admin/AdminSplitLayout.vue'
import { useViajudStore } from '@main/stores/viajud'
import AccessState from '@main/features/viajud/admin/AccessState.vue'
import ConfigState from '@main/features/viajud/admin/ConfigState.vue'
import { useViajudConfig } from '@main/features/viajud/admin/useViajudConfig'

const { t } = useI18n()
const store = useViajudStore()
const { config, error, loading, load } = useViajudConfig()
// Only the courts the robot reports can be set up.
const systems = computed(() =>
  store.systems.filter((system) => config.value?.sistemas?.[system.id])
)
</script>
