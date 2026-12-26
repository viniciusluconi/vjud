<template>
  <div class="min-w-0 space-y-2 text-sm">
    <p class="font-semibold [overflow-wrap:anywhere]">
      {{ notice.evento || t('viajud.notice.noDescription') }}
    </p>
    <p v-if="lines" class="text-muted-foreground [overflow-wrap:anywhere]">{{ lines }}</p>
    <dl class="flex flex-wrap gap-x-6 gap-y-2">
      <div v-for="[label, value] in facts" :key="label">
        <dt class="text-xs text-muted-foreground">{{ label }}</dt>
        <dd class="[overflow-wrap:anywhere]">{{ value }}</dd>
      </div>
    </dl>
    <slot />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useViajudStore } from '@main/stores/viajud'
import { isProjudi, noticeSituation } from '../lib/cases'
import { courtDay } from '../lib/dates'
import { courtUnitName, titleCase } from '../lib/text'

const props = defineProps({
  notice: { type: Object, required: true },
  // The case it belongs to; { sistema } alone is enough.
  item: { type: Object, required: true }
})
const { t } = useI18n()
const store = useViajudStore()
const projudi = computed(() => isProjudi(props.item.sistema))
const lines = computed(() =>
  !projudi.value
    ? ''
    : props.notice.linhas?.length
      ? props.notice.linhas.join(' · ')
      : props.notice.parte_juizo
)

const facts = computed(() => {
  const notice = props.notice
  const software = projudi.value ? 'projudi' : 'eproc'
  const start = courtDay(notice.inicio_prazo)
  const end = courtDay(notice.final_prazo)
  const common = [
    [
      t('viajud.notice.state'),
      t(`viajud.situation.${software}.${noticeSituation(notice, props.item)}`)
    ],
    [t('viajud.notice.sent'), courtDay(notice.data_envio)],
    [t('viajud.notice.readUntil'), courtDay(notice.ultimo_dia_ciencia)]
  ]
  const own = projudi.value
    ? [
        [
          t('viajud.notice.deadline'),
          start && end ? t('viajud.deadline.range', { from: start, to: end }) : start || end
        ],
        [t('viajud.notice.addressee'), notice.destino]
      ]
    : [
        [t('viajud.notice.deadline'), notice.prazo],
        [t('viajud.notice.starts'), start],
        [t('viajud.notice.ends'), end],
        [t('viajud.cases.kind'), titleCase(notice.classe)],
        [t('viajud.notice.subject'), notice.assunto],
        [
          t('viajud.cases.unit'),
          courtUnitName(props.item.capa?.juizo || notice.juizo, store.courtOf(props.item.sistema))
        ]
      ]
  return [...common, ...own].filter(([, value]) => value)
})
</script>
