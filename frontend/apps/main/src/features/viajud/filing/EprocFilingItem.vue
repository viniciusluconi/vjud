<template>
  <section
    class="space-y-4 rounded-lg border border-border p-4"
    :class="{ 'opacity-70': !item.incluido }"
  >
    <div>
      <h4 class="ui-subheading tabular-nums">{{ item.numero }}</h4>
      <p class="text-xs text-muted-foreground">
        {{ t('viajud.filing.eproc.petitionVersion', { version: item.versao }) }}
      </p>
    </div>
    <CheckLine v-if="batch" v-model="item.incluido" :disabled="disabled">
      {{ t('viajud.filing.eproc.include') }}
    </CheckLine>
    <NoteBox v-if="item.jaProtocolada" tone="warning">
      {{ t('viajud.filing.eproc.alreadyFiled', { receipt: item.jaProtocolada }) }}
    </NoteBox>
    <NoteBox v-if="item.abrir" tone="warning">{{ t('viajud.filing.eproc.willOpen') }}</NoteBox>
    <p v-if="item.providencia" class="text-sm [overflow-wrap:anywhere]">{{ item.providencia }}</p>

    <div class="space-y-2">
      <p :id="`${id}-event`" class="text-sm font-semibold">{{ t('viajud.filing.eproc.event') }}</p>
      <ComboBox
        :model-value="item.evento"
        align="start"
        :items="item.eventos.map((event) => ({ value: event, label: event }))"
        :placeholder="t('viajud.filing.eproc.chooseEvent')"
        :disabled="off"
        :aria-labelledby="`${id}-event`"
        button-class="h-auto min-h-10 whitespace-normal rounded-lg font-normal [&_.truncate]:whitespace-normal"
        @update:model-value="changeEvent"
      />
      <NoteBox v-if="querying" tone="progress" role="status">{{
        t('viajud.filing.eproc.querying')
      }}</NoteBox>
      <NoteBox v-else-if="failure" tone="error">
        <p>{{ failure }}</p>
        <Button type="button" size="sm" variant="outline" :disabled="off" @click="$emit('query')">
          {{ t('viajud.filing.eproc.queryAgain') }}
        </Button>
      </NoteBox>
      <p v-else-if="hint" class="text-sm text-warning" role="status">{{ hint }}</p>
    </div>

    <template v-if="answered">
      <fieldset class="space-y-2.5">
        <legend class="mb-2 text-sm font-semibold">{{ t('viajud.filing.eproc.deadlines') }}</legend>
        <CheckLine
          v-for="(deadline, index) in item.elegiveis"
          :key="deadline.seq"
          v-model="item.elegiveis[index].marcado"
          :disabled="off"
        >
          <strong class="font-semibold">{{
            t('viajud.filing.eproc.eventNumber', { number: deadline.seq })
          }}</strong>
          <template v-for="detail in deadlineDetails(deadline)" :key="detail">
            · {{ detail }}</template
          >
        </CheckLine>
        <p v-if="!item.elegiveis.length" class="text-sm text-muted-foreground">
          {{
            t(
              item.obrigatorio
                ? 'viajud.filing.eproc.deadlineRequired'
                : 'viajud.filing.eproc.deadlinesStay'
            )
          }}
        </p>
      </fieldset>

      <fieldset v-if="item.pendentes.length" class="space-y-2.5">
        <legend class="mb-2 text-sm font-semibold">{{ t('viajud.filing.eproc.pending') }}</legend>
        <template v-for="(pdf, index) in item.pendentes" :key="pdf.documento.id">
          <CheckLine
            v-if="pdf.situacao === 'anterior'"
            v-model="item.pendentes[index].substituir"
            :disabled="off"
          >
            {{
              t('viajud.filing.eproc.replace', {
                old: pdf.documento.versao,
                name: pdf.documento.nome,
                version: item.versao
              })
            }}
          </CheckLine>
          <p v-else class="text-sm text-muted-foreground [overflow-wrap:anywhere]">
            <span class="font-semibold text-foreground">{{ pdf.documento.nome }}</span> ·
            {{
              t(
                pdf.situacao === 'atual'
                  ? 'viajud.filing.eproc.pendingCurrent'
                  : 'viajud.filing.eproc.pendingOther'
              )
            }}
          </p>
        </template>
      </fieldset>
    </template>

    <fieldset class="space-y-3">
      <legend class="mb-2 text-sm font-semibold">{{ t('viajud.filing.eproc.documents') }}</legend>
      <EprocDocument
        v-for="(document, index) in item.documentos"
        :key="document.nome"
        v-model="item.documentos[index]"
        :types="item.tipos"
        :secrecy="item.sigilos"
        :disabled="off"
        @remove="item.documentos.splice(index, 1)"
      />
      <AddPdfs
        :disabled="off"
        :label="t('viajud.filing.addPdfsTo', { number: item.numero })"
        @add="add"
      >
        {{ t('viajud.filing.eproc.extrasHint') }}
      </AddPdfs>
    </fieldset>

    <div v-if="item.previstos.length" class="space-y-2">
      <p class="text-sm font-semibold">{{ t('viajud.filing.eproc.named') }}</p>
      <TextList :items="item.previstos" />
      <Label :for="`${id}-conference`" class="block pt-1">{{
        t('viajud.filing.eproc.conference')
      }}</Label>
      <Select v-model="item.conferencia" :disabled="off">
        <SelectTrigger :id="`${id}-conference`"
          ><SelectValue :placeholder="t('viajud.filing.eproc.choose')"
        /></SelectTrigger>
        <SelectContent>
          <SelectItem v-for="value in CONFERENCES" :key="value" :value="value">
            {{ t(`viajud.filing.eproc.conferenceOption.${value}`) }}
          </SelectItem>
        </SelectContent>
      </Select>
    </div>

    <p v-if="item.pronto && item.incluido" class="text-sm text-muted-foreground" role="status">
      {{ t('viajud.count.pdfs', { count: item.documentos.length }, item.documentos.length) }} ·
      {{ t('viajud.filing.eproc.marked', { count: marked }, marked) }}
    </p>
    <NoteBox v-if="problem" tone="error">{{ problem }}</NoteBox>
  </section>
</template>

<script setup>
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@shared-ui/components/ui/button'
import ComboBox from '@shared-ui/components/ui/combobox/ComboBox.vue'
import { Label } from '@shared-ui/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@shared-ui/components/ui/select'
import CheckLine from '../components/CheckLine.vue'
import NoteBox from '../components/NoteBox.vue'
import TextList from '../components/TextList.vue'
import { useViajudToast } from '../composables/useViajudToast'
import { eprocExtra, hasDocumentNamed } from '../lib/filing'
import AddPdfs from './AddPdfs.vue'
import EprocDocument from './EprocDocument.vue'

const CONFERENCES = ['incluidos', 'na_peca', 'nos_autos']

const props = defineProps({
  batch: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  querying: { type: Boolean, default: false },
  // eproc answered for the event chosen now.
  answered: { type: Boolean, default: false },
  // Why the query failed.
  failure: { type: String, default: '' },
  // What is missing, said after trying to send.
  problem: { type: String, default: '' }
})
const emit = defineEmits(['query'])
// From eprocItem and applyEprocOptions.
const item = defineModel({ type: Object, required: true })

const { t } = useI18n()
const toast = useViajudToast()
const id = useId()
const off = computed(() => props.disabled || !item.value.incluido)
const marked = computed(() => item.value.elegiveis.filter((deadline) => deadline.marcado).length)
const hint = computed(() => {
  if (!item.value.evento) return t('viajud.filing.eproc.eventNotOffered')
  return props.answered && !item.value.tipos.length
    ? t('viajud.filing.eproc.eventWithoutDocuments')
    : ''
})

const deadlineDetails = (deadline) =>
  [
    deadline.ato,
    deadline.data && t('viajud.filing.eproc.sentAt', { date: deadline.data }),
    deadline.fim && t('viajud.filing.eproc.endsAt', { date: deadline.fim }),
    deadline.pendente && t('viajud.filing.eproc.toOpen')
  ].filter(Boolean)

const changeEvent = (event) => {
  if (!event || event === item.value.evento) return
  item.value.evento = event
  emit('query')
}

const add = (files) => {
  for (const file of files) {
    if (hasDocumentNamed(item.value, file.name))
      toast.error(t('viajud.filing.eproc.sameName', { name: file.name }))
    else item.value.documentos.push(eprocExtra(item.value, file))
  }
}
</script>
