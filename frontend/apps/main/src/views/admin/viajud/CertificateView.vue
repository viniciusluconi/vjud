<template>
  <AdminSplitLayout>
    <template #content>
      <ConfigState
        :loading="loading && !config"
        :error="error"
        :ready="Boolean(config)"
        @retry="load"
      >
        <CertificateForm :certificate="config.certificado" @changed="load" @remove="remove" />
      </ConfigState>
      <ConfirmDialog v-model="question" />
    </template>
    <template #help>
      <p>{{ t('viajud.certificate.help') }}</p>
      <p>{{ t('viajud.certificate.helpEproc') }}</p>
    </template>
  </AdminSplitLayout>
</template>

<script setup>
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AdminSplitLayout from '@/layouts/admin/AdminSplitLayout.vue'
import api from '@main/api/viajud'
import CertificateForm from '@main/features/viajud/admin/CertificateForm.vue'
import ConfigState from '@main/features/viajud/admin/ConfigState.vue'
import { useViajudConfig } from '@main/features/viajud/admin/useViajudConfig'
import ConfirmDialog from '@main/features/viajud/components/ConfirmDialog.vue'
import { useViajudToast } from '@main/features/viajud/composables/useViajudToast'

const { t } = useI18n()
const toast = useViajudToast()
const { config, error, loading, load } = useViajudConfig()
const question = ref(null)

const remove = async () => {
  const sure = await new Promise((resolve) => {
    question.value = {
      title: t('viajud.certificate.remove'),
      description: t('viajud.certificate.removeDescription'),
      action: t('viajud.certificate.remove'),
      destructive: true,
      resolve
    }
  })
  if (!sure) return
  try {
    await api.deleteCertificate()
    toast.success(t('viajud.certificate.removed'))
  } catch (failure) {
    toast.error(failure)
  }
  load()
}
</script>
