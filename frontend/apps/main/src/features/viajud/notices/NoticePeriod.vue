<template>
  <!-- The deadline to answer; while the notice is unread, the last day to read it. -->
  <span class="tabular-nums">
    <span v-if="reading && !notice.final_prazo" class="block" :class="{ 'mb-1': notice.prazo }">
      <span class="block text-xs text-muted-foreground">{{ t('viajud.notice.readUntil') }}</span>
      <DeadlineDate :value="notice.ultimo_dia_ciencia" :live="live && !item.ciencia_protocolo" />
    </span>
    <span
      v-if="labelled && (notice.final_prazo || notice.prazo)"
      class="block text-xs text-muted-foreground"
    >
      {{ t('viajud.notice.deadline') }}
    </span>
    <template v-if="!notice.final_prazo && notice.prazo">{{ notice.prazo }}</template>
    <template v-else>
      <span v-if="notice.final_prazo && start" class="block text-xs text-muted-foreground">
        {{ t('viajud.deadline.from', { date: start }) }}
      </span>
      <DeadlineDate
        v-if="notice.final_prazo || !reading"
        :value="notice.final_prazo"
        :live="live"
      />
    </template>
  </span>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import DeadlineDate from '../components/DeadlineDate.vue'
import { courtDay } from '../lib/dates'

const props = defineProps({
  item: { type: Object, required: true },
  notice: { type: Object, required: true },
  live: { type: Boolean, default: false },
  // Says it is the deadline, where no column or title does.
  labelled: { type: Boolean, default: false }
})
const { t } = useI18n()
const reading = computed(() => courtDay(props.notice.ultimo_dia_ciencia))
const start = computed(() => courtDay(props.notice.inicio_prazo))
</script>
