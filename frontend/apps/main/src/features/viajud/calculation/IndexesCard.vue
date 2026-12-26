<template>
  <SectionCard :title="t('viajud.indexes.title')">
    <template #actions>
      <Button
        v-if="canUpdate"
        size="sm"
        variant="outline"
        :is-loading="updating"
        @click="$emit('update')"
      >
        {{ t('globals.messages.update') }}
      </Button>
    </template>
    <ul class="-mx-2">
      <li v-for="series in status.series" :key="series.serie">
        <button
          type="button"
          class="flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left text-sm outline-none transition-colors hover:bg-[var(--chat-hover)] focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none"
          :disabled="!series.meses"
          :aria-label="t('viajud.indexes.see', { name: series.nome })"
          @click="open(series)"
        >
          <span class="min-w-0 flex-1">
            <span class="block font-semibold">{{ series.nome }}</span>
            <span class="block text-xs text-muted-foreground">{{
              series.fonte || t('viajud.indexes.noData')
            }}</span>
            <span v-if="series.falhou" class="block text-xs text-warning">{{
              t('viajud.indexes.failed')
            }}</span>
          </span>
          <span v-if="series.fim" class="shrink-0 text-right tabular-nums">
            <span class="block">
              {{ month(series.fim) }}:
              <strong class="font-semibold">{{
                percent(series.serie, series.ultimo_valor)
              }}</strong>
            </span>
            <span class="block text-xs text-muted-foreground">
              {{
                t(
                  'viajud.indexes.months',
                  { count: series.meses, year: series.inicio?.slice(0, 4) || '' },
                  series.meses
                )
              }}
            </span>
          </span>
          <span v-else class="text-muted-foreground">—</span>
        </button>
      </li>
    </ul>
    <p class="mt-2 text-xs text-muted-foreground">
      {{
        status.atualizado_em
          ? t('viajud.indexes.updatedAt', { when: format.when(status.atualizado_em) })
          : t('viajud.indexes.neverUpdated')
      }}
      {{ t('viajud.indexes.automatic') }}
    </p>

    <Dialog v-model:open="showing">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{{ chosen?.nome }}</DialogTitle>
          <DialogDescription>{{ t('viajud.indexes.table') }}</DialogDescription>
        </DialogHeader>
        <NoteBox v-if="error" tone="error">{{ error }}</NoteBox>
        <div
          v-else
          class="relative max-h-[60dvh] min-h-32 overflow-auto rounded-lg border border-border"
        >
          <Spinner v-if="!rows" />
          <Table v-else>
            <TableHeader class="sticky top-0 bg-card">
              <TableRow>
                <TableHead class="pl-4">{{ t('viajud.indexes.month') }}</TableHead>
                <TableHead class="text-right">{{ t('viajud.indexes.rate') }}</TableHead>
                <TableHead class="pr-4 text-right">{{ t('viajud.indexes.source') }}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow v-for="row in rows" :key="row.competencia">
                <TableCell class="pl-4 tabular-nums">{{ month(row.competencia) }}</TableCell>
                <TableCell class="text-right tabular-nums">{{
                  percent(chosen.serie, row.valor)
                }}</TableCell>
                <TableCell class="pr-4 text-right text-xs text-muted-foreground">{{
                  row.fonte
                }}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </DialogContent>
    </Dialog>
  </SectionCard>
</template>

<script setup>
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '@main/api/viajud'
import { Button } from '@shared-ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@shared-ui/components/ui/dialog'
import { Spinner } from '@shared-ui/components/ui/spinner'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@shared-ui/components/ui/table'
import NoteBox from '../components/NoteBox.vue'
import SectionCard from '../components/SectionCard.vue'
import { useViajudFormat } from '../composables/useViajudFormat'
import { errorMessage } from '../composables/useViajudToast'
import { indexDecimals } from '../lib/calculation'

defineProps({
  // { series: [{ serie, nome, meses, inicio, fim, ultimo_valor, fonte, falhou }], atualizado_em }
  status: { type: Object, required: true },
  canUpdate: { type: Boolean, default: false },
  updating: { type: Boolean, default: false }
})
defineEmits(['update'])

const { t } = useI18n()
const format = useViajudFormat()
const showing = ref(false)
const chosen = ref(null)
const rows = ref(null)
const error = ref('')

// "2026-11" → "11/2026"
const month = (value) => `${value.slice(5, 7)}/${value.slice(0, 4)}`
const percent = (series, value) => `${format.number(value, indexDecimals(series))}%`

const open = async (series) => {
  chosen.value = series
  rows.value = null
  error.value = ''
  showing.value = true
  try {
    const { data } = await api.getIndexes(series.serie)
    if (chosen.value === series) rows.value = data.data.tabela
  } catch (failure) {
    error.value = errorMessage(failure)
  }
}
</script>
