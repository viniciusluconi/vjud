<template>
  <section
    ref="root"
    class="box space-y-5 bg-card p-4 sm:p-5"
    tabindex="-1"
    aria-labelledby="calc-result-title"
  >
    <div class="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
      <h2 id="calc-result-title" class="ui-heading">{{ t('viajud.calc.result') }}</h2>
      <FileList v-if="files.length" class="w-full lg:max-w-sm" :files="files" />
    </div>
    <NoteBox v-if="result.avisos?.length" tone="warning">
      <p v-for="warning in result.avisos" :key="warning">{{ warning }}</p>
    </NoteBox>
    <dl class="grid gap-x-6 gap-y-2.5 text-sm sm:grid-cols-2 xl:grid-cols-3">
      <div v-for="fact in facts" :key="fact.label + fact.value" class="min-w-0">
        <dt class="text-xs text-muted-foreground">{{ fact.label }}</dt>
        <dd class="[overflow-wrap:anywhere]">{{ fact.value }}</dd>
      </div>
    </dl>

    <div class="overflow-x-auto rounded-lg border border-border">
      <table class="calc-table min-w-[56rem]">
        <thead>
          <tr>
            <th scope="col">{{ t('viajud.calc.number') }}</th>
            <th scope="col">{{ t('viajud.calc.description') }}</th>
            <th scope="col">{{ t('globals.terms.date') }}</th>
            <th scope="col" class="number">{{ t('viajud.calc.original') }}</th>
            <th scope="col" class="number">{{ t('viajud.calc.corrected') }}</th>
            <th scope="col" class="number">{{ result.rotulo_juros }}</th>
            <th scope="col">{{ t('viajud.calc.interestPeriod') }}</th>
            <th scope="col" class="number">{{ t('viajud.total') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, index) in result.parcelas" :key="index">
            <td>{{ index + 1 }}</td>
            <td class="[overflow-wrap:anywhere]">{{ row.descricao }}</td>
            <td>{{ format.day(row.data) }}</td>
            <td class="number">{{ format.number(row.valor) }}</td>
            <td class="number">{{ format.number(row.valor_corrigido) }}</td>
            <td class="number">{{ format.number(row.juros_valor) }}</td>
            <td>
              {{
                row.juros_desde
                  ? t('viajud.deadline.range', { from: format.day(row.juros_desde), to: until })
                  : t('viajud.calc.noInterest')
              }}
            </td>
            <td class="number">{{ format.number(row.total) }}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colspan="3">{{ t('viajud.calc.totals') }}</th>
            <td class="number">{{ format.number(totals.valor) }}</td>
            <td class="number">{{ format.number(totals.valor_corrigido) }}</td>
            <td class="number">{{ format.number(totals.juros_valor) }}</td>
            <td />
            <td class="number">{{ format.number(totals.total) }}</td>
          </tr>
        </tfoot>
      </table>
    </div>

    <div v-if="result.abatimentos?.length" class="space-y-2">
      <h3 class="ui-subheading">{{ t('viajud.calc.payments') }}</h3>
      <div class="overflow-x-auto rounded-lg border border-border">
        <table class="calc-table min-w-[40rem]">
          <thead>
            <tr>
              <th scope="col">{{ t('globals.terms.date') }}</th>
              <th scope="col">{{ t('viajud.calc.description') }}</th>
              <th scope="col" class="number">{{ t('viajud.calc.paid') }}</th>
              <th scope="col" class="number">{{ t('viajud.calc.toInterest') }}</th>
              <th scope="col" class="number">{{ t('viajud.calc.toCapital') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, index) in result.abatimentos" :key="index">
              <td>{{ format.day(row.data) }}</td>
              <td class="[overflow-wrap:anywhere]">{{ row.descricao }}</td>
              <td class="number">{{ format.number(row.valor) }}</td>
              <td class="number">{{ format.number(row.juros) }}</td>
              <td class="number">{{ format.number(row.capital) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="ml-auto max-w-md space-y-2 text-sm">
      <dl class="space-y-1.5">
        <div
          v-for="line in lines"
          :key="line.label"
          class="flex justify-between gap-4"
          :class="{ 'border-t border-border pt-1.5 font-medium': line.strong }"
        >
          <dt>{{ line.label }}</dt>
          <dd class="whitespace-nowrap tabular-nums">{{ format.money(line.value) }}</dd>
        </div>
      </dl>
      <p class="flex items-baseline justify-between gap-4 rounded-lg bg-accent px-3.5 py-3">
        <span class="font-semibold">{{ t('viajud.calc.grandTotal') }}</span>
        <strong class="whitespace-nowrap text-xl font-bold tabular-nums">{{
          format.money(result.total)
        }}</strong>
      </p>
      <p class="text-xs text-muted-foreground">
        {{
          t('viajud.calc.inWords', { text: result.placeholders?.TOTAL_CALCULO || '', date: until })
        }}
      </p>
    </div>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import FileList from '../components/FileList.vue'
import NoteBox from '../components/NoteBox.vue'
import { useViajudFormat } from '../composables/useViajudFormat'
import { splitCriterion } from '../lib/calculation'

const props = defineProps({
  // The answer of POST /calculo.
  result: { type: Object, required: true },
  // The statement's PDF and DOCX, when they were made.
  files: { type: Array, default: () => [] }
})
const { t } = useI18n()
const format = useViajudFormat()
const root = ref(null)

const until = computed(() => format.day(props.result.parametros.data_calculo))
const totals = computed(() => props.result.totais_parcelas || {})
const facts = computed(() => {
  const { autos, credor, devedor } = props.result.parametros
  return [
    { label: t('viajud.calc.caseNumber'), value: autos },
    { label: t('viajud.calc.creditor'), value: credor },
    { label: t('viajud.calc.debtor'), value: devedor },
    ...(props.result.criterios_texto || []).map(splitCriterion)
  ].filter((fact) => fact.value)
})
const lines = computed(() => [
  ...(props.result.abatimentos?.length
    ? [
        { label: t('viajud.calc.updatedInstalments'), value: props.result.bruto },
        { label: t('viajud.calc.updatedPayments'), value: -props.result.abatido }
      ]
    : []),
  { label: t('viajud.calc.subtotal'), value: props.result.subtotal, strong: true },
  ...(props.result.acrescimos || []).map((row) => ({
    label: `${row.descricao} (${format.number(row.percentual)}%)`,
    value: row.valor
  }))
])

const show = () => {
  root.value?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  root.value?.focus({ preventScroll: true })
}
defineExpose({ show })
</script>

<style scoped>
.calc-table {
  @apply w-full text-left text-sm;
}
.calc-table th,
.calc-table td {
  @apply px-3 py-2.5 align-top tabular-nums;
}
.calc-table thead {
  @apply border-b border-border bg-muted/40 text-muted-foreground;
}
.calc-table thead th {
  @apply align-bottom font-medium;
}
.calc-table tbody tr {
  @apply border-b border-border/60 last:border-0;
}
.calc-table tfoot {
  @apply border-t border-border bg-muted/40 font-medium;
}
.calc-table .number {
  @apply whitespace-nowrap text-right;
}
</style>
