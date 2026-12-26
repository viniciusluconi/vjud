<template>
  <CaseColumns>
    <SectionCard :title="t('viajud.analysis.advice')">
      <div class="space-y-3 text-sm leading-relaxed [overflow-wrap:anywhere]">
        <p class="text-base font-semibold">{{ result.providencia || '—' }}</p>
        <p v-if="result.justificativa" class="whitespace-pre-line">{{ result.justificativa }}</p>
        <NoteBox v-if="result.gerar_peca === false && result.motivo_sem_peca" tone="warning">
          <p>
            <strong v-if="result.depende_do_cliente" class="font-semibold">
              {{ t('viajud.analysis.dependsOnClient') }}
            </strong>
            {{ result.motivo_sem_peca }}
          </p>
        </NoteBox>
        <p v-if="result.ato_pendente">
          <strong class="font-semibold">{{ t('viajud.analysis.pendingAct') }}</strong>
          {{ result.ato_pendente }}
        </p>
      </div>
    </SectionCard>
    <SectionCard v-for="list in lists" :key="list.title" :title="list.title">
      <TextList :items="list.items" />
    </SectionCard>

    <template #side>
      <SectionCard
        v-if="fromCourt || deadline.termo_final_estimado || deadline.base_legal"
        :title="t(fromCourt ? 'viajud.notice.deadline' : 'viajud.analysis.deadline')"
      >
        <p class="text-[32px] leading-10 tabular-nums">
          {{ fromCourt || deadline.termo_final_estimado || '—' }}
        </p>
        <dl class="mt-2 space-y-1.5 text-sm">
          <div v-if="deadline.base_legal">
            <dt class="inline text-muted-foreground">{{ t('viajud.analysis.legalBasis') }}</dt>
            <dd class="ml-1 inline">{{ deadline.base_legal }}</dd>
          </div>
          <div v-if="deadline.contagem">
            <dt class="inline text-muted-foreground">{{ t('viajud.analysis.counting') }}</dt>
            <dd class="ml-1 inline">{{ deadline.contagem }}</dd>
          </div>
        </dl>
        <p v-if="deadline.observacao" class="mt-1.5 text-sm text-muted-foreground">
          {{ deadline.observacao }}
        </p>
        <p class="mt-2 text-xs text-muted-foreground">
          {{ t(fromCourt ? 'viajud.analysis.courtDeadline' : 'viajud.analysis.checkDeadline') }}
        </p>
      </SectionCard>

      <SectionCard v-if="facts.length" :title="t('viajud.analysis.record')">
        <dl class="space-y-2 text-sm">
          <div v-for="[label, value] in facts" :key="label">
            <dt class="text-xs text-muted-foreground">{{ label }}</dt>
            <dd class="[overflow-wrap:anywhere]">{{ value }}</dd>
          </div>
        </dl>
      </SectionCard>

      <SectionCard v-if="calculation" :title="t('viajud.nav.calculation')">
        <p class="text-xs text-muted-foreground">
          {{
            t('viajud.analysis.totalUntil', {
              date: format.day(calculation.parametros?.data_calculo)
            })
          }}
        </p>
        <p class="mb-2 text-[32px] leading-10 tabular-nums">{{ format.money(calculation.total) }}</p>
        <TextList :items="calculation.criterios_texto" />
        <template v-if="result.calculo?.fontes?.length">
          <p class="mb-1 mt-3 text-xs text-muted-foreground">{{ t('viajud.analysis.sources') }}</p>
          <TextList :items="result.calculo.fontes" />
        </template>
        <NoteBox v-if="calculation.avisos?.length" tone="warning" class="mt-3">
          <p v-for="warning in calculation.avisos" :key="warning">{{ warning }}</p>
        </NoteBox>
      </SectionCard>

      <SectionCard v-if="clientMessage" :title="t('viajud.analysis.clientMessage')">
        <template #actions>
          <Button size="xs" variant="outline" @click="actions.run({ action: 'copiar' }, item)">
            <IconCopy aria-hidden="true" />
            {{ t('globals.terms.copy') }}
          </Button>
        </template>
        <p
          class="whitespace-pre-line rounded-lg bg-muted p-3 text-sm leading-relaxed [overflow-wrap:anywhere]"
        >
          {{ clientMessage }}
        </p>
      </SectionCard>
    </template>
  </CaseColumns>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCopy from '~icons/material-symbols/content-copy-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import NoteBox from '../components/NoteBox.vue'
import SectionCard from '../components/SectionCard.vue'
import TextList from '../components/TextList.vue'
import { useViajudActions } from '../composables/useViajudActions'
import { useViajudFormat } from '../composables/useViajudFormat'
import { courtDeadline } from '../lib/cases'
import { templateName } from '../lib/text'
import CaseColumns from './CaseColumns.vue'

const props = defineProps({ item: { type: Object, required: true } })
const { t } = useI18n()
const actions = useViajudActions()
const format = useViajudFormat()

const result = computed(() => props.item.resultado || {})
const deadline = computed(() => result.value.prazo || {})
const fromCourt = computed(() => courtDeadline(props.item))
const calculation = computed(() => result.value._calculo)
const clientMessage = computed(() => (result.value.mensagem_cliente || '').trim())

const lists = computed(() =>
  [
    { title: t('viajud.analysis.documents'), items: result.value.documentos_anexar },
    { title: t('viajud.analysis.risks'), items: result.value.riscos },
    { title: t('viajud.analysis.notes'), items: result.value.observacoes }
  ].filter((list) => (list.items || []).some((text) => String(text).trim()))
)

const facts = computed(() =>
  [
    [
      t('viajud.analysis.client'),
      result.value.cliente &&
        result.value.cliente + (result.value.polo_cliente ? ` (${result.value.polo_cliente})` : '')
    ],
    [t('viajud.analysis.otherParty'), result.value.parte_contraria],
    [t('viajud.analysis.stage'), result.value.fase],
    [t('viajud.analysis.template'), templateName(result.value.modelo_utilizado)]
  ].filter(([, value]) => value)
)
</script>
