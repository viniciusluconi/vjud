<template>
  <form class="box space-y-6 bg-card p-4 sm:p-6" autocomplete="off" @submit.prevent="save">
    <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
      <h2 class="ui-heading">{{ t('viajud.court.accessTo', { system: store.nameOf(system) }) }}</h2>
      <AccessState :state="state" />
    </div>

    <NoteBox v-if="state.suspenso" tone="error">
      <p>{{ state.suspenso.mensagem }}</p>
      <p>
        {{
          state.suspenso.manual
            ? t('viajud.court.stoppedHelp')
            : t('viajud.court.pausedHelp', { when: format.upcoming(state.suspenso.retomar_em) })
        }}
      </p>
    </NoteBox>
    <p v-else-if="state.mensagem" class="text-sm text-muted-foreground">{{ state.mensagem }}</p>
    <p v-if="state.desvio_relogio" class="text-sm text-muted-foreground">
      {{
        t(state.desvio_relogio > 0 ? 'viajud.court.clockBehind' : 'viajud.court.clockAhead', {
          count: Math.abs(state.desvio_relogio)
        })
      }}
    </p>

    <FormGrid compact>
      <FieldLabel v-slot="{ id }" :label="t('viajud.court.user')">
        <Input :id="id" v-model="form.usuario" autocomplete="off" :placeholder="saved('usuario')" />
      </FieldLabel>
      <FieldLabel v-slot="{ id }" :label="t('globals.terms.password')">
        <Input
          :id="id"
          v-model="form.senha"
          type="password"
          autocomplete="new-password"
          :placeholder="saved('senha')"
        />
      </FieldLabel>
      <FieldLabel v-slot="{ id }" :label="t('viajud.court.totp')">
        <Input
          :id="id"
          v-model="form.totp"
          type="password"
          autocomplete="off"
          :placeholder="saved('totp')"
        />
      </FieldLabel>
    </FormGrid>
    <p class="text-xs text-muted-foreground">{{ t('viajud.court.totpHint') }}</p>

    <CheckLine v-if="isProjudi(system)" v-model="form.sociedade">{{
      t('viajud.court.firm')
    }}</CheckLine>

    <FieldLabel :label="t('viajud.court.loginUrl')" :hint="t('viajud.court.loginUrlHint')">
      <template #default="{ id, describedBy }">
        <Input
          :id="id"
          v-model="form.url_login"
          type="url"
          :aria-describedby="describedBy"
          placeholder="https://"
        />
      </template>
    </FieldLabel>

    <NoteBox v-if="testing" tone="progress" role="status">{{ t('viajud.court.testing') }}</NoteBox>
    <div class="flex flex-wrap items-center gap-2">
      <Button type="submit" :is-loading="saving" :disabled="testing || !changed">{{
        t('globals.messages.save')
      }}</Button>
      <Button
        type="button"
        variant="outline"
        :is-loading="testing"
        :disabled="saving"
        @click="test"
      >
        {{ t('viajud.court.test') }}
      </Button>
      <Button type="button" variant="outline" @click="$emit('screen')">
        <IconScreen aria-hidden="true" />{{ t('viajud.court.screen') }}
      </Button>
      <Button
        v-if="state.configurado"
        type="button"
        variant="ghost"
        class="text-destructive sm:ml-auto"
        @click="$emit('remove')"
      >
        {{ t('viajud.court.remove') }}
      </Button>
    </div>
    <p class="text-xs text-muted-foreground">{{ t('viajud.court.captchaHint') }}</p>
  </form>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconScreen from '~icons/material-symbols/screenshot-monitor-outline-rounded'
import api from '@main/api/viajud'
import FormGrid from '@shared-ui/components/FormGrid.vue'
import { Button } from '@shared-ui/components/ui/button'
import { Input } from '@shared-ui/components/ui/input'
import { useViajudStore } from '@main/stores/viajud'
import CheckLine from '../components/CheckLine.vue'
import FieldLabel from '../components/FieldLabel.vue'
import NoteBox from '../components/NoteBox.vue'
import { useViajudFormat } from '../composables/useViajudFormat'
import { useViajudToast } from '../composables/useViajudToast'
import { isProjudi } from '../lib/cases'
import { courtSecrets } from '../lib/courts'
import AccessState from './AccessState.vue'

const props = defineProps({
  system: { type: String, required: true },
  // The answer of GET /config.
  config: { type: Object, required: true }
})
const emit = defineEmits(['changed', 'screen', 'remove'])

const { t } = useI18n()
const store = useViajudStore()
const format = useViajudFormat()
const toast = useViajudToast()
const saving = ref(false)
const testing = ref(false)

const state = computed(() => props.config.sistemas?.[props.system] || {})
const savedUrl = computed(() => state.value.url_login || '')
const savedFirm = computed(() => props.config.config?.projudi_sociedade === '1')
const form = reactive({
  usuario: '',
  senha: '',
  totp: '',
  url_login: savedUrl.value,
  sociedade: savedFirm.value
})
const secretsChanged = computed(
  () => Boolean(form.usuario || form.senha || form.totp) || form.url_login.trim() !== savedUrl.value
)
const firmChanged = computed(() => isProjudi(props.system) && form.sociedade !== savedFirm.value)
const changed = computed(() => secretsChanged.value || firmChanged.value)

// The saved values never come back to the browser: only that there is one.
const saved = (field) =>
  props.config.segredos?.[`${props.system}_${field}`] ? t('viajud.court.savedSecret') : ''

const persist = async () => {
  if (secretsChanged.value) {
    await api.updateSecrets(courtSecrets(props.system, form))
    Object.assign(form, { usuario: '', senha: '', totp: '' })
  }
  if (firmChanged.value) await api.updateConfig({ projudi_sociedade: form.sociedade ? '1' : '0' })
}

const save = async () => {
  if (saving.value || testing.value || !changed.value) return
  saving.value = true
  try {
    await persist()
    toast.success(t('viajud.court.saved'))
    emit('changed')
  } catch (error) {
    toast.error(error)
  } finally {
    saving.value = false
  }
}

// Tests what is on the screen: what was typed is saved first.
const test = async () => {
  if (testing.value) return
  testing.value = true
  try {
    if (changed.value) await persist()
    await api.courtAction(props.system, 'testar')
    toast.success(t('viajud.court.testOk', { system: store.nameOf(props.system) }))
  } catch (error) {
    toast.error(error)
  } finally {
    testing.value = false
    emit('changed')
  }
}
</script>
