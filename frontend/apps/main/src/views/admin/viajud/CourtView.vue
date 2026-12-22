<template>
  <AdminSplitLayout>
    <template #content>
      <div class="mb-5">
        <CustomBreadcrumb
          :links="[
            { path: 'viajud-courts', label: t('viajud.admin.courts') },
            { path: '', label: store.labelOf(system) }
          ]"
        />
      </div>
      <ConfigState
        :loading="loading && !config"
        :error="error"
        :ready="Boolean(config)"
        @retry="load"
      >
        <CourtForm
          v-if="config.sistemas?.[system]"
          :key="system"
          :system="system"
          :config="config"
          @changed="load"
          @screen="watching = true"
          @remove="remove"
        />
        <NoteBox v-else tone="warning">{{ t('viajud.court.access.unavailable') }}</NoteBox>
      </ConfigState>
      <CourtScreenDialog v-if="watching" :system="system" :ask="ask" @close="closeScreen" />
      <ConfirmDialog v-model="question" />
    </template>
    <template #help>
      <p>{{ t('viajud.court.helpTotp') }}</p>
      <p>{{ t('viajud.court.helpLogin') }}</p>
      <p v-if="isProjudi(system)">
        {{ t('viajud.court.helpCertificate') }}
        <router-link class="link-style" :to="{ name: 'viajud-certificate' }">{{
          t('viajud.admin.certificate')
        }}</router-link>
      </p>
    </template>
  </AdminSplitLayout>
</template>

<script setup>
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { CustomBreadcrumb } from '@shared-ui/components/ui/breadcrumb'
import AdminSplitLayout from '@/layouts/admin/AdminSplitLayout.vue'
import api from '@main/api/viajud'
import { useViajudStore } from '@main/stores/viajud'
import ConfigState from '@main/features/viajud/admin/ConfigState.vue'
import CourtForm from '@main/features/viajud/admin/CourtForm.vue'
import CourtScreenDialog from '@main/features/viajud/admin/CourtScreenDialog.vue'
import { useViajudConfig } from '@main/features/viajud/admin/useViajudConfig'
import ConfirmDialog from '@main/features/viajud/components/ConfirmDialog.vue'
import NoteBox from '@main/features/viajud/components/NoteBox.vue'
import { useViajudToast } from '@main/features/viajud/composables/useViajudToast'
import { isProjudi } from '@main/features/viajud/lib/cases'

const props = defineProps({ system: { type: String, required: true } })
const { t } = useI18n()
const store = useViajudStore()
const toast = useViajudToast()
const { config, error, loading, load } = useViajudConfig()
const watching = ref(false)
const question = ref(null)
const ask = (options) => new Promise((resolve) => (question.value = { ...options, resolve }))

// A login finished on the court's screen changes the state shown here.
const closeScreen = () => {
  watching.value = false
  load()
}

const remove = async () => {
  const sure = await ask({
    title: t('viajud.court.remove'),
    description: t('viajud.court.removeDescription', { system: store.nameOf(props.system) }),
    action: t('viajud.court.remove'),
    destructive: true
  })
  if (!sure) return
  try {
    await api.updateSecrets({
      limpar: ['usuario', 'senha', 'totp'].map((field) => `${props.system}_${field}`)
    })
    toast.success(t('viajud.court.removed'))
  } catch (failure) {
    toast.error(failure)
  }
  load()
}
</script>
