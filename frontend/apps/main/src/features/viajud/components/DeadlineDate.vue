<template>
  <span v-if="!day" class="text-muted-foreground">—</span>
  <span v-else class="tabular-nums" :class="tone">
    {{ day }}
    <span v-if="note" class="block text-xs font-semibold">{{ note }}</span>
  </span>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { courtDay, daysUntil, parseCourtDate } from '../lib/dates'

const props = defineProps({
  // The date as the court writes it, "dd/mm/yyyy" with anything around it.
  value: { type: String, default: '' },
  // Highlight it when it is near or past: only while the deadline is still owed.
  live: { type: Boolean, default: false }
})

const { t } = useI18n()
const day = computed(() => courtDay(props.value))
const days = computed(() => (props.live && day.value ? daysUntil(parseCourtDate(day.value)) : null))
const note = computed(() => {
  if (days.value === null || days.value > 2) return ''
  if (days.value < 0) return t('viajud.deadline.overdue')
  return [t('globals.terms.today'), t('viajud.deadline.tomorrow'), t('viajud.deadline.inTwoDays')][
    days.value
  ]
})
const tone = computed(() =>
  !note.value
    ? ''
    : days.value < 0
      ? 'font-semibold text-destructive'
      : 'font-semibold text-warning'
)
</script>
