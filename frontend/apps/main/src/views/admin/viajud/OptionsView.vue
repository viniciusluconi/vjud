<template>
  <AdminSplitLayout>
    <template #content>
      <ConfigState
        :loading="loading && !config"
        :error="error"
        :ready="Boolean(config)"
        @retry="load"
      >
        <OptionsForm :config="config" @changed="load" />
      </ConfigState>
    </template>
    <template #help>
      <p>{{ t('viajud.options.help') }}</p>
      <p>{{ t('viajud.options.helpLimits') }}</p>
    </template>
  </AdminSplitLayout>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import AdminSplitLayout from '@/layouts/admin/AdminSplitLayout.vue'
import ConfigState from '@main/features/viajud/admin/ConfigState.vue'
import OptionsForm from '@main/features/viajud/admin/OptionsForm.vue'
import { useViajudConfig } from '@main/features/viajud/admin/useViajudConfig'

const { t } = useI18n()
const { config, error, loading, load } = useViajudConfig()
</script>
