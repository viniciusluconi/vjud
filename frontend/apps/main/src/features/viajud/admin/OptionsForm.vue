<template>
  <form class="space-y-6" @submit.prevent="save">
    <section class="box space-y-5 bg-card p-4 sm:p-6">
      <div class="space-y-1">
        <h2 class="ui-heading">{{ t('viajud.options.reading') }}</h2>
        <p class="ui-description text-muted-foreground">
          {{ t('viajud.options.readingDescription') }}
        </p>
      </div>
      <OptionSwitch v-model="reading" :label="t('viajud.options.readingOn')" />
      <FormGrid v-if="reading === '1'" compact>
        <FieldLabel
          v-slot="{ id }"
          :label="t('viajud.options.interval')"
          :hint="t('viajud.options.intervalHint')"
        >
          <Input
            :id="id"
            v-model="form.lista_auto_min"
            type="number"
            min="10"
            max="240"
            step="1"
            required
          />
        </FieldLabel>
        <FieldLabel
          v-slot="{ id }"
          :label="t('viajud.options.from')"
          :hint="t('viajud.options.hoursHint')"
        >
          <TimeField
            :id="id"
            v-model="form.lista_auto_inicio"
            class="h-10 rounded-lg px-3.5 shadow-none"
            :aria-label="t('viajud.options.from')"
          />
        </FieldLabel>
        <FieldLabel v-slot="{ id }" :label="t('viajud.options.until')">
          <TimeField
            :id="id"
            v-model="form.lista_auto_fim"
            class="h-10 rounded-lg px-3.5 shadow-none"
            :aria-label="t('viajud.options.until')"
          />
        </FieldLabel>
      </FormGrid>
    </section>

    <section class="box space-y-5 bg-card p-4 sm:p-6">
      <h2 class="ui-heading">{{ t('viajud.options.ai') }}</h2>
      <OptionSwitch
        v-for="key in ['ia_roteamento', 'pesquisa_web']"
        :key="key"
        v-model="form[key]"
        :label="t(`viajud.options.${key}`)"
        :hint="t(`viajud.options.${key}_hint`)"
      />
      <p class="text-sm text-muted-foreground">
        {{ t('viajud.options.provider') }}
        <router-link class="link-style" :to="{ name: 'ai-providers' }">{{
          t('viajud.options.providerLink')
        }}</router-link>
      </p>
      <OptionNumbers v-model="form" :fields="AI_NUMBERS" />
    </section>

    <section class="box space-y-5 bg-card p-4 sm:p-6">
      <h2 class="ui-heading">{{ t('viajud.options.statement') }}</h2>
      <FormGrid>
        <OptionField
          v-for="key in ['demonstrativo_modo', 'indice_padrao', 'metodo_correcao']"
          :key="key"
          v-model="form[key]"
          :name="key"
          :values="CHOICES[key]"
        />
      </FormGrid>
      <NoteBox v-if="!config.soffice" tone="error">{{ t('viajud.options.noPdf') }}</NoteBox>
    </section>

    <section class="box space-y-5 bg-card p-4 sm:p-6">
      <h2 class="ui-heading">{{ t('viajud.options.files') }}</h2>
      <OptionField
        v-model="form.coleta_modo"
        name="coleta_modo"
        :values="CHOICES.coleta_modo"
        hint
      />
      <OptionSwitch
        v-model="form.ocr_ativo"
        :label="t('viajud.options.ocr_ativo')"
        :hint="t('viajud.options.ocr_ativo_hint')"
      />
      <OptionNumbers v-model="form" :fields="FILE_NUMBERS" />
    </section>

    <div class="flex items-center gap-3">
      <Button type="submit" :is-loading="saving" :disabled="!Object.keys(changes).length">{{
        t('globals.messages.save')
      }}</Button>
    </div>
  </form>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '@main/api/viajud'
import FormGrid from '@shared-ui/components/FormGrid.vue'
import TimeField from '@shared-ui/components/TimeField.vue'
import { Button } from '@shared-ui/components/ui/button'
import { Input } from '@shared-ui/components/ui/input'
import FieldLabel from '../components/FieldLabel.vue'
import NoteBox from '../components/NoteBox.vue'
import { useViajudToast } from '../composables/useViajudToast'
import { changedOptions } from '../lib/courts'
import OptionField from './OptionField.vue'
import OptionNumbers from './OptionNumbers.vue'
import OptionSwitch from './OptionSwitch.vue'

const DEFAULT_INTERVAL = '60'
const CHOICES = {
  demonstrativo_modo: ['ambos', 'anexo', 'separado'],
  indice_padrao: ['ipca15', 'ipca', 'inpc'],
  metodo_correcao: ['pro_rata', 'mensal'],
  coleta_modo: ['exportacao', 'documentos']
}
// [option, minimum, maximum, step], as the server accepts them.
const AI_NUMBERS = [
  ['ia_timeout_min', 5, 90, 1],
  ['analises_simultaneas', 1, 6, 1],
  ['tentativas_gerador', 0, 4, 1]
]
const FILE_NUMBERS = [
  ['max_docs', 5, 40, 1],
  ['max_chars_pacote', 20000, 400000, 1],
  ['max_chars_documento', 10, 400000, 1],
  ['ocr_max_paginas', 0, 2000, 1],
  ['consultas_hora', 1, 200, 1]
]
const KEYS = [
  'lista_auto_min',
  'lista_auto_inicio',
  'lista_auto_fim',
  'ia_roteamento',
  'pesquisa_web',
  'ocr_ativo',
  ...Object.keys(CHOICES),
  ...AI_NUMBERS.map(([key]) => key),
  ...FILE_NUMBERS.map(([key]) => key)
]

const props = defineProps({
  // The answer of GET /config.
  config: { type: Object, required: true }
})
const emit = defineEmits(['changed'])

const { t } = useI18n()
const toast = useViajudToast()
const saving = ref(false)
// Every option is text, on and off being '1' and '0'.
const form = reactive(
  Object.fromEntries(KEYS.map((key) => [key, String(props.config.config?.[key] ?? '')]))
)
// An interval of zero is how the server knows the reading is off.
const reading = computed({
  get: () => (String(form.lista_auto_min) === '0' ? '0' : '1'),
  set: (on) => (form.lista_auto_min = on === '1' ? DEFAULT_INTERVAL : '0')
})
const changes = computed(() => changedOptions(form, props.config.config || {}))

const save = async () => {
  if (saving.value) return
  saving.value = true
  try {
    await api.updateConfig(changes.value)
    toast.success(t('globals.messages.savedSuccessfully'))
    emit('changed')
  } catch (error) {
    toast.error(error)
  } finally {
    saving.value = false
  }
}
</script>
