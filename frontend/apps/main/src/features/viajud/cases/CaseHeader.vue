<template>
  <header class="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between lg:gap-6">
    <div class="min-w-0 space-y-1.5">
      <p v-if="parties" class="ui-subheading [overflow-wrap:anywhere]">{{ parties }}</p>
      <p v-if="courtUnit" class="text-sm text-muted-foreground">{{ courtUnit }}</p>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
        <CaseStateBadge :state="caseState(item)" />
        <span class="text-muted-foreground">{{ store.nameOf(item.sistema) }}</span>
        <span v-if="item.versao" class="text-muted-foreground">
          {{ t('viajud.case.version', { version: item.versao }) }}
        </span>
        <CaseOwner :item="item" :lock="actions.lock" :free="t('viajud.owner.free')" @run="run" />
      </div>
    </div>

    <div class="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-3 lg:justify-end">
      <dl v-if="dates.length" class="flex gap-6">
        <div v-for="date in dates" :key="date.label">
          <dt class="text-xs text-muted-foreground">{{ date.label }}</dt>
          <dd class="text-sm font-medium">
            <NoticePeriod v-if="date.notice" :item="item" :notice="date.notice" :live="date.live" />
            <DeadlineDate v-else-if="date.reading" :value="date.reading" :live="date.live" />
            <template v-else>{{ date.text }}</template>
          </dd>
        </div>
      </dl>
      <div class="flex items-center gap-2">
        <CaseActionButton
          v-if="actions.primary"
          :action="actions.primary"
          :case-number="item.numero"
          size="default"
          @run="run"
        />
        <CaseActionsMenu
          :actions="actions.others"
          :case-number="item.numero"
          size="icon"
          variant="outline"
          @run="run"
        />
      </div>
    </div>
  </header>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useViajudStore } from '@main/stores/viajud'
import CaseActionButton from '../components/CaseActionButton.vue'
import CaseActionsMenu from '../components/CaseActionsMenu.vue'
import CaseOwner from '../components/CaseOwner.vue'
import CaseStateBadge from '../components/CaseStateBadge.vue'
import DeadlineDate from '../components/DeadlineDate.vue'
import { useViajudActions } from '../composables/useViajudActions'
import { caseActions, caseState, deadlineIsLive, isProjudi, mainNotice } from '../lib/cases'
import { courtUnitName, titleCase } from '../lib/text'
import NoticePeriod from '../notices/NoticePeriod.vue'
import { caseDraft } from './caseDrafts'

const props = defineProps({ item: { type: Object, required: true } })
const { t } = useI18n()
const store = useViajudStore()
const viajud = useViajudActions()

const notice = computed(() => mainNotice(props.item))
const projudi = computed(() => isProjudi(props.item.sistema))
const actions = computed(() => caseActions(props.item, store.agent, { onPage: true }))

const parties = computed(() => {
  const { cliente, parte_contraria: other } = props.item.resultado || {}
  if (cliente) return other ? `${cliente} × ${other}` : cliente
  if (!projudi.value) return ''
  return props.item.capa?.parte || notice.value.linhas?.[0] || notice.value.parte_juizo || ''
})
const courtUnit = computed(() =>
  [
    titleCase(props.item.capa?.classe || (projudi.value ? '' : notice.value.classe)),
    courtUnitName(
      props.item.capa?.juizo || (projudi.value ? notice.value.linhas?.[1] : notice.value.juizo),
      store.courtOf(props.item.sistema)
    )
  ]
    .filter(Boolean)
    .join(' · ')
)

const dates = computed(() => {
  const live = deadlineIsLive(props.item)
  const estimated = props.item.resultado?.prazo?.termo_final_estimado
  const rows = []
  if (notice.value.final_prazo) {
    rows.push({ label: t('viajud.notice.deadline'), notice: notice.value, live })
  } else if (estimated) rows.push({ label: t('viajud.case.estimatedDeadline'), text: estimated })
  if (projudi.value && notice.value.ultimo_dia_ciencia && !notice.value.final_prazo) {
    rows.push({
      label: t('viajud.notice.readUntil'),
      reading: notice.value.ultimo_dia_ciencia,
      live: live && !props.item.ciencia_protocolo
    })
  }
  return rows
})

// An orientation still being typed goes along with the generation it was typed for.
const run = (action) =>
  viajud.run(action, props.item, { orientation: caseDraft(props.item.id).orientacao ?? undefined })
</script>
