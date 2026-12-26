<template>
  <div class="grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-4">
    <section v-for="card in cards" :key="card.title" class="box min-w-0 bg-card p-4 sm:p-5">
      <h2 class="text-sm font-semibold tracking-label text-muted-foreground">{{ card.title }}</h2>
      <p class="mt-1 text-[32px] leading-10 tabular-nums">
        {{ format.count(card.value) }}
      </p>
      <p v-for="line in card.lines" :key="line" class="text-xs tabular-nums text-muted-foreground">
        {{ line }}
      </p>
    </section>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useViajudFormat } from '../composables/useViajudFormat'

const props = defineProps({ home: { type: Object, required: true } })
const { t } = useI18n()
const format = useViajudFormat()

const cards = computed(() => {
  const done = props.home.cumpridas
  const received = props.home.recebidas
  const compare = (key, value) => t(key, { count: format.count(value) })
  const mine = (value) => (value ? [compare('viajud.home.byYou', value)] : [])
  return [
    {
      title: t('viajud.home.doneToday'),
      value: done.hoje,
      lines: [compare('viajud.home.yesterday', done.ontem), ...mine(done.minhas?.hoje)]
    },
    {
      title: t('viajud.home.doneWeek'),
      value: done.semana,
      lines: [compare('viajud.home.lastWeek', done.semana_anterior), ...mine(done.minhas?.semana)]
    },
    {
      title: t('viajud.home.doneMonth'),
      value: done.mes,
      lines: [compare('viajud.home.lastMonth', done.mes_anterior), ...mine(done.minhas?.mes)]
    },
    {
      title: t('viajud.home.pending'),
      value: props.home.pendentes.todas.total,
      lines: [
        compare('viajud.home.receivedToday', received.hoje),
        compare('viajud.home.receivedWeek', received.semana)
      ]
    }
  ]
})
</script>
