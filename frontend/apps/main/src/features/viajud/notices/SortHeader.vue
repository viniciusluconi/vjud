<template>
  <th
    scope="col"
    :aria-sort="active ? (direction === 'desc' ? 'descending' : 'ascending') : 'none'"
  >
    <span class="inline-flex max-w-full items-center gap-1">
      <span class="truncate" :class="{ 'text-foreground': active }">{{ label }}</span>
      <button
        type="button"
        class="grid size-6 shrink-0 place-items-center rounded outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring can-hover:hover:bg-muted can-hover:hover:text-foreground"
        :class="active ? 'text-foreground' : 'opacity-60 can-hover:hover:opacity-100'"
        :aria-label="`${label}: ${hint}`"
        :title="hint"
        @click="$emit('sort', column)"
      >
        <component :is="icon" class="size-4" aria-hidden="true" />
      </button>
    </span>
  </th>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconAscending from '~icons/material-symbols/arrow-upward-rounded'
import IconDescending from '~icons/material-symbols/arrow-downward-rounded'
import IconUnsorted from '~icons/material-symbols/swap-vert-rounded'

const props = defineProps({
  label: { type: String, required: true },
  // One of ORDERS.
  column: { type: String, required: true },
  // The order and direction in use.
  order: { type: String, required: true },
  direction: { type: String, required: true },
  // Orders by date instead of from A to Z.
  date: { type: Boolean, default: false }
})
defineEmits(['sort'])

const { t } = useI18n()
const active = computed(() => props.order === props.column)
const icon = computed(() => {
  if (!active.value) return IconUnsorted
  return props.direction === 'desc' ? IconDescending : IconAscending
})
// What a click does next.
const hint = computed(() => {
  const descending = active.value && props.direction === 'asc'
  if (props.date) return t(descending ? 'viajud.sort.latest' : 'viajud.sort.soonest')
  return t(descending ? 'viajud.sort.za' : 'viajud.sort.az')
})
</script>
