<template>
  <div class="box space-y-6 bg-card p-4 sm:p-6">
    <div class="space-y-1">
      <h2 class="ui-heading">{{ t('viajud.certificate.title') }}</h2>
      <p class="ui-description text-muted-foreground">{{ t('viajud.certificate.description') }}</p>
    </div>
    <div v-if="certificate" class="flex flex-wrap items-center gap-3 rounded-lg bg-muted px-4 py-3">
      <IconCertificate class="size-6 text-primary" aria-hidden="true" />
      <div class="min-w-48 flex-1">
        <p class="font-semibold [overflow-wrap:anywhere]">{{ certificate.titular }}</p>
        <p class="text-sm" :class="expired ? 'text-destructive' : 'text-muted-foreground'">
          {{
            t(expired ? 'viajud.certificate.expired' : 'viajud.certificate.validUntil', {
              date: format.day(certificate.validade)
            })
          }}
        </p>
      </div>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        class="ml-auto text-destructive"
        @click="$emit('remove')"
      >
        {{ t('viajud.certificate.remove') }}
      </Button>
    </div>
    <p v-else class="text-sm text-muted-foreground">{{ t('viajud.certificate.none') }}</p>

    <form class="space-y-5" @submit.prevent="save">
      <FormGrid>
        <FieldLabel v-slot="{ id }" :label="t('viajud.certificate.file')">
          <Input :id="id" ref="field" type="file" accept=".pfx,.p12" class="pt-2" @change="pick" />
        </FieldLabel>
        <FieldLabel v-slot="{ id }" :label="t('viajud.certificate.password')">
          <Input :id="id" v-model="password" type="password" autocomplete="new-password" />
        </FieldLabel>
      </FormGrid>
      <NoteBox v-if="problem" tone="error">{{ problem }}</NoteBox>
      <Button type="submit" :is-loading="saving" :disabled="!file || Boolean(problem) || !password">
        {{ t(certificate ? 'viajud.certificate.replace' : 'viajud.certificate.save') }}
      </Button>
    </form>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCertificate from '~icons/material-symbols/workspace-premium-outline-rounded'
import api from '@main/api/viajud'
import FormGrid from '@shared-ui/components/FormGrid.vue'
import { Button } from '@shared-ui/components/ui/button'
import { Input } from '@shared-ui/components/ui/input'
import FieldLabel from '../components/FieldLabel.vue'
import NoteBox from '../components/NoteBox.vue'
import { useViajudFormat } from '../composables/useViajudFormat'
import { useViajudToast } from '../composables/useViajudToast'
import { officeClock } from '../lib/dates'

const MAX_BYTES = 1024 * 1024

const props = defineProps({
  // { titular, validade, digital } or null
  certificate: { type: Object, default: null }
})
const emit = defineEmits(['changed', 'remove'])

const { t } = useI18n()
const format = useViajudFormat()
const toast = useViajudToast()
const field = ref(null)
const file = ref(null)
const password = ref('')
const saving = ref(false)

const expired = computed(() => {
  const until = String(props.certificate?.validade || '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(until) && until < officeClock().day
})
const problem = computed(() => {
  if (!file.value) return ''
  if (!/\.(pfx|p12)$/i.test(file.value.name)) return t('viajud.certificate.wrongFile')
  return !file.value.size || file.value.size > MAX_BYTES ? t('viajud.certificate.wrongSize') : ''
})

const pick = (event) => (file.value = event.target.files[0] || null)
const readBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = () => reject(new Error(t('viajud.certificate.unreadable')))
    reader.readAsDataURL(blob)
  })

const save = async () => {
  if (saving.value || !file.value || problem.value || !password.value) return
  saving.value = true
  try {
    await api.updateCertificate({
      nome: file.value.name,
      arquivo: await readBase64(file.value),
      senha: password.value
    })
    file.value = null
    if (field.value?.$el) field.value.$el.value = ''
    toast.success(t('viajud.certificate.saved'))
    emit('changed')
  } catch (error) {
    toast.error(error)
  } finally {
    // The password does not stay on the screen, whatever happened.
    password.value = ''
    saving.value = false
  }
}
</script>
