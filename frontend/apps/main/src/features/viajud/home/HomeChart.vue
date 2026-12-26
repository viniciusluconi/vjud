<template>
  <SectionCard :title="t('viajud.home.chart.title')">
    <template v-if="!empty" #actions>
      <span class="text-xs text-muted-foreground">
        {{ t('viajud.home.chart.period', { days: series.length }) }}
      </span>
      <Button size="xs" variant="outline" :aria-pressed="asTable" @click="asTable = !asTable">
        {{ t(asTable ? 'viajud.home.chart.showChart' : 'viajud.home.chart.showTable') }}
      </Button>
    </template>

    <EmptyState
      v-if="empty"
      :icon="IconTask"
      :title="t('viajud.home.chart.empty', { days: series.length })"
      :description="t('viajud.home.chart.emptyDescription')"
    />
    <div v-else-if="asTable" class="max-h-[400px] overflow-auto">
      <Table>
        <TableHeader class="sticky top-0 bg-card">
          <TableRow>
            <TableHead>{{ t('globals.terms.day') }}</TableHead>
            <TableHead v-for="category in categories" :key="category" class="text-right">
              {{ category }}
            </TableHead>
            <TableHead class="text-right">{{ t('viajud.total') }}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="day in [...series].reverse()" :key="day.dia">
            <TableCell class="tabular-nums">{{ format.day(day.dia) }}</TableCell>
            <TableCell class="text-right tabular-nums">{{ day.peticoes }}</TableCell>
            <TableCell class="text-right tabular-nums">{{ day.renuncias }}</TableCell>
            <TableCell class="text-right tabular-nums">{{
              day.peticoes + day.renuncias
            }}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
    <div v-else role="img" :aria-label="t('viajud.home.chart.label', { days: series.length })">
      <!-- The chart's own legend adds its height to the card's. -->
      <ul class="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <li
          v-for="(category, index) in categories"
          :key="category"
          class="flex items-center gap-1.5"
        >
          <span
            class="size-2.5 rounded-full"
            :class="index ? 'bg-[hsl(var(--vis-secondary-color))]' : 'bg-primary'"
            aria-hidden="true"
          />
          {{ category }}
        </li>
      </ul>
      <BarChart
        class="h-[260px] lg:h-[360px]"
        :show-legend="false"
        :data="data"
        index="day"
        :categories="categories"
        type="stacked"
        :rounded-corners="3"
        :x-formatter="(tick) => data[tick]?.day ?? ''"
        :y-formatter="(tick) => (Number.isInteger(tick) ? tick : '')"
      />
    </div>
  </SectionCard>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconTask from '~icons/material-symbols/task-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { BarChart } from '@shared-ui/components/ui/chart-bar'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@shared-ui/components/ui/table'
import EmptyState from '../components/EmptyState.vue'
import SectionCard from '../components/SectionCard.vue'
import { useViajudFormat } from '../composables/useViajudFormat'

const props = defineProps({
  // [{ dia, peticoes, renuncias }], oldest first.
  series: { type: Array, required: true }
})

const { t } = useI18n()
const format = useViajudFormat()
const asTable = ref(false)
const empty = computed(() => !props.series.some((day) => day.peticoes || day.renuncias))
const categories = computed(() => [
  t('viajud.home.chart.petitions'),
  t('viajud.home.chart.waivers')
])
const data = computed(() =>
  props.series.map((day) => ({
    day: format.day(day.dia).slice(0, 5),
    [categories.value[0]]: day.peticoes,
    [categories.value[1]]: day.renuncias
  }))
)
</script>
