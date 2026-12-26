<template>
  <SectionCard :title="t(eproc ? 'viajud.history.eproc' : 'viajud.history.projudi')">
    <ul class="divide-y divide-border/60 text-sm">
      <li v-for="record in records" :key="record.id" class="space-y-2 py-3 first:pt-1 last:pb-0">
        <NoteBox
          v-if="!record.recibo && ['incerto', 'falhou'].includes(record.estado)"
          :tone="record.estado === 'incerto' ? 'warning' : 'error'"
        >
          <p>
            {{ record.mensagem }}
            <strong v-if="record.ciencia" class="font-semibold">
              {{ t(eproc ? 'viajud.history.openedEproc' : 'viajud.history.openedProjudi') }}
            </strong>
          </p>
        </NoteBox>
        <p v-else class="font-semibold [overflow-wrap:anywhere]">{{ titleOf(record) }}</p>
        <ToneBadge v-if="record.urgente" tone="attention">{{
          t('viajud.history.urgent')
        }}</ToneBadge>
        <p class="text-xs text-muted-foreground">{{ metaOf(record) }}</p>
        <template v-if="eproc">
          <p class="text-xs">{{ deadlinesOf(record) }}</p>
          <TextList
            v-if="!record.renuncia"
            :items="(record.documentos || []).map((file) => file.nome)"
          />
        </template>
        <SettleActions v-if="canReconcile(record, store.agent)" :item="item" :record="record" />
      </li>
    </ul>
  </SectionCard>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useViajudStore } from '@main/stores/viajud'
import NoteBox from '../components/NoteBox.vue'
import SectionCard from '../components/SectionCard.vue'
import TextList from '../components/TextList.vue'
import ToneBadge from '../components/ToneBadge.vue'
import { useViajudFormat } from '../composables/useViajudFormat'
import { canReconcile, isEproc } from '../lib/cases'
import SettleActions from './SettleActions.vue'

const props = defineProps({ item: { type: Object, required: true } })
const { t } = useI18n()
const store = useViajudStore()
const format = useViajudFormat()
const eproc = computed(() => isEproc(props.item.sistema))

// On Projudi an old try that failed without opening the notice no longer matters.
const records = computed(() =>
  props.item.protocolos.filter(
    (record) =>
      eproc.value ||
      record.assinatura === props.item.assinatura ||
      record.recibo ||
      record.estado === 'incerto' ||
      (record.estado === 'falhou' && record.ciencia)
  )
)

const titleOf = (record) => {
  if (!record.recibo) return record.mensagem
  if (!eproc.value) return t('viajud.message.receipt', { receipt: record.recibo })
  return t(record.renuncia ? 'viajud.history.eprocWaived' : 'viajud.message.filedEproc', {
    receipt: record.recibo
  })
}
const metaOf = (record) =>
  [
    eproc.value && record.evento,
    format.when(record.atualizado_em),
    t('viajud.case.version', { version: record.versao }),
    record.usuario
  ]
    .filter(Boolean)
    .join(' · ')
const deadlinesOf = (record) => {
  const events = (record.prazos || []).map((deadline) =>
    t('viajud.history.event', { number: deadline.seq })
  )
  const list = events.length ? events.join(', ') : t('viajud.history.noDeadline')
  return t(record.renuncia ? 'viajud.history.waivedDeadlines' : 'viajud.history.deadlines', {
    list
  })
}
</script>
