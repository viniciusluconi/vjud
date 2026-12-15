<template>
  <!-- A chip centred over the conversation, as in WhatsApp. -->
  <div v-if="variant === 'pill'" class="flex justify-center">
    <span class="chat-chip rounded-[7.5px] px-3 py-1 text-xs font-medium text-muted-foreground">
      {{ pillLabel }}
    </span>
  </div>
  <div v-else class="flex items-center gap-3">
    <div class="h-px flex-1 bg-border"></div>
    <span class="text-xs text-muted-foreground">{{ label }}</span>
    <div class="h-px flex-1 bg-border"></div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { isToday, isYesterday, format } from 'date-fns'

const props = defineProps({
  date: {
    type: [String, Date],
    required: true
  },
  // 'line' draws a rule either side of the label; 'pill' a chip, labelled as WhatsApp does.
  variant: {
    type: String,
    default: 'line'
  }
})

const { t, locale } = useI18n()

const label = computed(() => {
  const date = new Date(props.date)
  if (isToday(date)) return t('globals.terms.today')
  if (isYesterday(date)) return t('globals.terms.yesterday')
  return format(date, 'd MMM yyyy')
})

// Today, yesterday, the weekday within the last week, then the full date.
const pillLabel = computed(() => {
  const date = new Date(props.date)
  if (Number.isNaN(date.getTime())) return ''
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86400000)
  if (days <= 0) return t('globals.terms.today')
  if (days === 1) return t('globals.terms.yesterday')
  if (days < 7) {
    const weekday = date.toLocaleDateString(locale.value, { weekday: 'long' })
    return weekday.charAt(0).toUpperCase() + weekday.slice(1)
  }
  return date.toLocaleDateString(locale.value, { day: '2-digit', month: '2-digit', year: 'numeric' })
})
</script>
