<template>
  <SectionCard :title="t('viajud.home.deadlines')">
    <dl class="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
      <div v-for="band in bands" :key="band.key" class="rounded-lg bg-muted px-3 py-2">
        <dt class="text-xs text-muted-foreground">{{ t(`viajud.home.band.${band.key}`) }}</dt>
        <dd
          class="text-lg font-semibold tabular-nums"
          :class="band.total ? band.tone : 'text-muted-foreground'"
        >
          {{ format.count(band.total) }}
        </dd>
      </div>
    </dl>
    <HomeCaseList v-if="rows.length" v-slot="{ row }" :rows="rows">
      <span class="block font-medium" :class="{ 'text-warning-600': row.days <= 2 }">{{
        row.in
      }}</span>
      <span class="block text-xs tabular-nums text-muted-foreground">{{ row.date }}</span>
    </HomeCaseList>
    <EmptyState
      v-else
      :icon="IconEvent"
      :title="t('viajud.home.noDeadline')"
      :description="t('viajud.home.noDeadlineDescription')"
    />
  </SectionCard>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconEvent from '~icons/material-symbols/event-outline-rounded'
import { useViajudStore } from '@main/stores/viajud'
import EmptyState from '../components/EmptyState.vue'
import SectionCard from '../components/SectionCard.vue'
import { useViajudFormat } from '../composables/useViajudFormat'
import HomeCaseList from './HomeCaseList.vue'

const props = defineProps({
  // { vencido, hoje, amanha, semana }, each { total }
  deadlines: { type: Object, required: true },
  // [{ id, numero, sistema, evento, data, dias, tipo }]
  next: { type: Array, required: true }
})

const { t } = useI18n()
const store = useViajudStore()
const format = useViajudFormat()

const TONES = {
  vencido: 'text-destructive',
  hoje: 'text-warning-600',
  amanha: 'text-warning-600',
  semana: ''
}
const bands = computed(() =>
  Object.entries(TONES).map(([key, tone]) => ({
    key,
    tone,
    total: props.deadlines[key]?.total || 0
  }))
)

const inDays = (days) =>
  days === 0
    ? t('globals.terms.today')
    : days === 1
      ? t('viajud.deadline.tomorrow')
      : t('viajud.deadline.inDays', { count: days }, days)

const rows = computed(() =>
  props.next.map((entry, index) => ({
    key: `${entry.id}-${index}`,
    id: entry.id,
    number: entry.numero,
    days: entry.dias,
    in: inDays(entry.dias),
    date: format.day(entry.data),
    text:
      [entry.tipo === 'ciencia' ? t('viajud.deadline.lastReadingDay') : '', entry.evento]
        .filter(Boolean)
        .join(' · ') || store.labelOf(entry.sistema)
  }))
)
</script>
